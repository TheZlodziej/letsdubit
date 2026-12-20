"""Makes mossformer2_ss_16k.onnx (DUB-56): the two-speaker split, from the weights ClearerVoice-Studio publishes.

Run once, by hand; the file goes on this repo's `models` release.

    git clone --depth 1 https://github.com/modelscope/ClearerVoice-Studio
    curl -LO https://huggingface.co/alibabasglab/MossFormer2_SS_16K/resolve/main/last_best_checkpoint.pt
    pip install torch onnx onnxruntime numpy rotary_embedding_torch einops torchinfo
    python tools/export-mossformer2.py ClearerVoice-Studio last_best_checkpoint.pt mossformer2_ss_16k.onnx

Input `mix`: [1, 32000] (2 s at 16 kHz, mono). Output `speakers`: [1, 2, 32000]. The length is fixed: the model's
position code doesn't export with a free length, and 2 s is the window its authors decode with.
"""
import os
import sys
import types

import numpy as np
import torch

WINDOW = 32000


def main(repo: str, weights: str, out: str) -> None:
    sys.path.insert(0, os.path.join(repo, "clearvoice", "clearvoice", "models"))
    from mossformer2_ss.mossformer2 import MossFormer2_SS_16K

    args = types.SimpleNamespace(encoder_embedding_dim=512, mossformer_sequence_dim=512, num_mossformer_layer=24, encoder_kernel_size=16, num_spks=2)
    model = MossFormer2_SS_16K(args).model
    saved = torch.load(weights, map_location="cpu", weights_only=False)
    saved = saved.get("model", saved)
    model.load_state_dict({k.removeprefix("module."): v for k, v in saved.items()}, strict=True)
    model.eval()

    class Both(torch.nn.Module):
        def __init__(self, inner):
            super().__init__()
            self.inner = inner

        def forward(self, mix):
            return torch.stack(list(self.inner(mix)), 1)

    both = Both(model)
    mix = torch.randn(1, WINDOW) * 0.1
    with torch.no_grad():
        want = both(mix).numpy()
        torch.onnx.export(both, (mix,), out, input_names=["mix"], output_names=["speakers"], opset_version=17, dynamo=False)

    import onnxruntime

    got = onnxruntime.InferenceSession(out, providers=["CPUExecutionProvider"]).run(None, {"mix": mix.numpy()})[0]
    off = float(np.abs(got - want).max())
    print(f"{out}: {os.path.getsize(out) / 1e6:.0f} MB, off by at most {off:.4f} from PyTorch")
    if off > 0.02:
        sys.exit("the export doesn't match the model")


if __name__ == "__main__":
    main(*sys.argv[1:4])
