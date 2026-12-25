//! The little of ONNX Runtime the two-speaker split needs (DUB-56), through its C API. sherpa-onnx links ONNX
//! Runtime statically, so `OrtGetApiBase` is already in the program; a second copy would clash with it.
//! On a Mac a second one, with Core ML, comes from a file shipped with the app (DUB-111): it's opened while the app
//! runs, so the two never meet, and without it everything runs on the processor.
//! Nothing of it leaves this file: the adapter sees samples in and samples out.

use std::ffi::{c_char, c_int, c_void, CStr, CString};
use std::io;
use std::path::Path;
use std::ptr::null_mut;

#[repr(C)]
struct ApiBase {
    get_api: unsafe extern "system" fn(u32) -> *const *const c_void,
    get_version: unsafe extern "system" fn() -> *const c_char,
}

unsafe extern "C" {
    fn OrtGetApiBase() -> *const ApiBase;
}

/// The API as of ONNX Runtime 1.14: every function used here is older, and newer runtimes still serve it.
const API_VERSION: u32 = 14;

// Where each function sits in `struct OrtApi` (onnxruntime_c_api.h). The table only ever grows at the end, so
// these hold for every version; counted from the 1.22 and 1.28 headers, which agree.
const GET_ERROR_MESSAGE: usize = 2;
const CREATE_ENV: usize = 3;
const CREATE_SESSION_FROM_ARRAY: usize = 8;
const RUN: usize = 9;
const CREATE_SESSION_OPTIONS: usize = 10;
const SET_INTRA_OP_NUM_THREADS: usize = 24;
const CREATE_TENSOR_WITH_DATA: usize = 49;
const GET_TENSOR_MUTABLE_DATA: usize = 51;
const CREATE_CPU_MEMORY_INFO: usize = 69;
const ADD_FREE_DIMENSION_OVERRIDE_BY_NAME: usize = 124;
const APPEND_EXECUTION_PROVIDER: usize = 216;
const RELEASE_ENV: usize = 92;
const RELEASE_STATUS: usize = 93;
const RELEASE_MEMORY_INFO: usize = 94;
const RELEASE_SESSION: usize = 95;
const RELEASE_VALUE: usize = 96;
const RELEASE_SESSION_OPTIONS: usize = 100;

type Status = *mut c_void;
type Release = unsafe extern "system" fn(*mut c_void);

#[derive(Clone, Copy)]
struct Api(*const *const c_void);

impl Api {
    /// The ONNX Runtime in the program.
    fn get() -> io::Result<Self> {
        // SAFETY: a static table.
        Self::of(unsafe { OrtGetApiBase() })
    }

    /// The ONNX Runtime in the file at `library`, which stays open until the app ends.
    #[cfg(target_os = "macos")]
    fn open(library: &Path) -> io::Result<Self> {
        unsafe extern "C" {
            fn dlopen(path: *const c_char, mode: c_int) -> *mut c_void;
            fn dlsym(library: *mut c_void, name: *const c_char) -> *mut c_void;
        }
        const NOW_AND_LOCAL: c_int = 0x2 | 0x4;
        let path = CString::new(library.display().to_string()).map_err(io::Error::other)?;
        // SAFETY: OrtGetApiBase has this signature in every ONNX Runtime.
        unsafe {
            let opened = dlopen(path.as_ptr(), NOW_AND_LOCAL);
            let base = if opened.is_null() { null_mut() } else { dlsym(opened, c"OrtGetApiBase".as_ptr()) };
            if base.is_null() {
                return Err(io::Error::other(format!("can't open {}", library.display())));
            }
            Self::of(std::mem::transmute::<*mut c_void, unsafe extern "C" fn() -> *const ApiBase>(base)())
        }
    }

    #[cfg(not(target_os = "macos"))]
    fn open(_: &Path) -> io::Result<Self> {
        Err(io::ErrorKind::Unsupported.into())
    }

    fn of(base: *const ApiBase) -> io::Result<Self> {
        // SAFETY: `base` is ONNX Runtime's own static table; GetApi answers null for a version it doesn't serve.
        let api = unsafe { ((*base).get_api)(API_VERSION) };
        if api.is_null() { Err(io::Error::other("ONNX Runtime is too old")) } else { Ok(Api(api)) }
    }

    /// The function at `index`, as the type the caller names.
    /// SAFETY: `F` must be the C signature of that entry.
    unsafe fn at<F: Copy>(self, index: usize) -> F {
        unsafe { std::mem::transmute_copy(&*self.0.add(index)) }
    }

    fn check(self, status: Status) -> io::Result<()> {
        if status.is_null() {
            return Ok(());
        }
        // SAFETY: a non-null status holds a message until released.
        unsafe {
            let message: unsafe extern "system" fn(Status) -> *const c_char = self.at(GET_ERROR_MESSAGE);
            let why = CStr::from_ptr(message(status)).to_string_lossy().into_owned();
            self.at::<Release>(RELEASE_STATUS)(status);
            Err(io::Error::other(why))
        }
    }
}

/// What a model runs on.
#[derive(Clone, Copy)]
pub enum On<'a> {
    /// The processor, with this many threads.
    Processor(usize),
    /// The Mac's GPU, through the ONNX Runtime with Core ML in this file.
    Gpu(&'a Path),
}

/// Core ML on the GPU. Not its Neural Engine: on an M2 Pro that was 5 times slower for the music model and its answer
/// was off by a quarter (Jakub's Mac, 24 Dec). The older NeuralNetwork format was slower than the processor.
const CORE_ML: ([*const c_char; 2], [*const c_char; 2]) =
    ([c"ModelFormat".as_ptr(), c"MLComputeUnits".as_ptr()], [c"MLProgram".as_ptr(), c"CPUAndGPU".as_ptr()]);

/// A model with one input and one output, both float tensors of fixed shape.
pub struct Session {
    api: Api,
    env: *mut c_void,
    session: *mut c_void,
    memory: *mut c_void,
    input: CString,
    output: CString,
}

impl Session {
    /// `one` names a size of the input the model leaves open, taken as 1: Core ML plans for sizes it knows.
    pub fn load(model: &Path, input: &str, output: &str, one: Option<&CStr>, on: On) -> io::Result<Self> {
        let api = match on {
            On::Processor(_) => Api::get()?,
            On::Gpu(library) => Api::open(library)?,
        };
        // Read here and handed over as bytes: the path would have to be UTF-16 on Windows.
        let bytes = std::fs::read(model)?;
        let name = |s: &str| CString::new(s).map_err(io::Error::other);
        let mut s = Session { api, env: null_mut(), session: null_mut(), memory: null_mut(), input: name(input)?, output: name(output)? };
        // SAFETY: each call matches its C signature; what is made is released in Drop, also when a later call fails.
        unsafe {
            let create_env: unsafe extern "system" fn(c_int, *const c_char, *mut *mut c_void) -> Status = api.at(CREATE_ENV);
            api.check(create_env(3, c"letsdubit".as_ptr(), &mut s.env))?; // 3: log errors only
            let mut options = null_mut();
            let create_options: unsafe extern "system" fn(*mut *mut c_void) -> Status = api.at(CREATE_SESSION_OPTIONS);
            api.check(create_options(&mut options))?;
            let set_threads: unsafe extern "system" fn(*mut c_void, c_int) -> Status = api.at(SET_INTRA_OP_NUM_THREADS);
            let create: unsafe extern "system" fn(*mut c_void, *const c_void, usize, *mut c_void, *mut *mut c_void) -> Status = api.at(CREATE_SESSION_FROM_ARRAY);
            let fix: unsafe extern "system" fn(*mut c_void, *const c_char, i64) -> Status = api.at(ADD_FREE_DIMENSION_OVERRIDE_BY_NAME);
            let append: unsafe extern "system" fn(*mut c_void, *const c_char, *const *const c_char, *const *const c_char, usize) -> Status = api.at(APPEND_EXECUTION_PROVIDER);
            let ready = one.map_or(Ok(()), |name| api.check(fix(options, name.as_ptr(), 1))).and_then(|()| match on {
                On::Processor(threads) => api.check(set_threads(options, threads as c_int)),
                On::Gpu(_) => api.check(append(options, c"CoreML".as_ptr(), CORE_ML.0.as_ptr(), CORE_ML.1.as_ptr(), 2)),
            });
            let made = ready.and_then(|()| api.check(create(s.env, bytes.as_ptr().cast(), bytes.len(), options, &mut s.session)));
            api.at::<Release>(RELEASE_SESSION_OPTIONS)(options);
            made?;
            let cpu: unsafe extern "system" fn(c_int, c_int, *mut *mut c_void) -> Status = api.at(CREATE_CPU_MEMORY_INFO);
            api.check(cpu(1, 0, &mut s.memory))?; // the arena allocator, default memory
        }
        Ok(s)
    }

    /// Runs the model on `input` (of `shape`) and copies `out_len` floats of the answer.
    pub fn run(&self, input: &mut [f32], shape: &[i64], out_len: usize) -> io::Result<Vec<f32>> {
        let api = self.api;
        // SAFETY: the tensor borrows `input` for the call only; the output is copied before it's released.
        unsafe {
            let tensor: unsafe extern "system" fn(*mut c_void, *mut c_void, usize, *const i64, usize, c_int, *mut *mut c_void) -> Status = api.at(CREATE_TENSOR_WITH_DATA);
            let mut value = null_mut();
            api.check(tensor(self.memory, input.as_mut_ptr().cast(), std::mem::size_of_val(input), shape.as_ptr(), shape.len(), 1, &mut value))?; // 1: float
            let run: unsafe extern "system" fn(*mut c_void, *const c_void, *const *const c_char, *const *const c_void, usize, *const *const c_char, usize, *mut *mut c_void) -> Status = api.at(RUN);
            let (names_in, names_out, values) = ([self.input.as_ptr()], [self.output.as_ptr()], [value.cast_const()]);
            let mut out = null_mut();
            let ran = api.check(run(self.session, std::ptr::null(), names_in.as_ptr(), values.as_ptr(), 1, names_out.as_ptr(), 1, &mut out));
            api.at::<Release>(RELEASE_VALUE)(value);
            ran?;
            let data: unsafe extern "system" fn(*mut c_void, *mut *mut c_void) -> Status = api.at(GET_TENSOR_MUTABLE_DATA);
            let mut floats = null_mut();
            let got = api.check(data(out, &mut floats)).map(|()| std::slice::from_raw_parts(floats.cast::<f32>(), out_len).to_vec());
            api.at::<Release>(RELEASE_VALUE)(out);
            got
        }
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        // SAFETY: each pointer was made by this API and is released once.
        unsafe {
            for (what, index) in [(self.memory, RELEASE_MEMORY_INFO), (self.session, RELEASE_SESSION), (self.env, RELEASE_ENV)] {
                if !what.is_null() {
                    self.api.at::<Release>(index)(what);
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    /// The program holds the ONNX Runtime sherpa-onnx brought: this fails to link without it.
    #[test]
    fn the_onnx_runtime_in_the_program_answers() {
        // SAFETY: a static, NUL-ended string.
        let v = unsafe { std::ffi::CStr::from_ptr(((*super::OrtGetApiBase()).get_version)()).to_string_lossy().into_owned() };
        assert!(v.split('.').next().and_then(|n| n.parse::<u32>().ok()).is_some_and(|n| n >= 1), "{v}");
        assert!(super::Api::get().is_ok());
    }
}
