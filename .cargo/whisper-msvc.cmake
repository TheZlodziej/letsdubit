# The cmake crate replaces CMAKE_<LANG>_FLAGS_RELEASE on MSVC and drops /O2,
# which made whisper.cpp about ten times slower. Put the optimisation back.
if(MSVC)
  string(APPEND CMAKE_C_FLAGS_RELEASE " /O2 /Ob2 /DNDEBUG")
  string(APPEND CMAKE_CXX_FLAGS_RELEASE " /O2 /Ob2 /DNDEBUG")
  string(APPEND CMAKE_C_FLAGS_RELWITHDEBINFO " /O2 /Ob2 /DNDEBUG")
  string(APPEND CMAKE_CXX_FLAGS_RELWITHDEBINFO " /O2 /Ob2 /DNDEBUG")
endif()
