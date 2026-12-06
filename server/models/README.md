# Local Pip voice assets

Pip uses Kokoro-82M v1.0 (Apache-2.0), quantized CPU model, and the af_heart style data shipped with kokoro-js. The runtime forbids remote model downloads. It does not use a cloud text-to-speech API.

Run `npm run voice:setup` to copy any previously cached model files into this directory. If they are missing, `npm run voice:setup -- --download` explicitly downloads the required files once from the pinned upstream revision. Or manually place the three JSON files and onnx/model_quantized.onnx inside Kokoro-82M-v1.0-ONNX/. Run `npm run voice:check` to confirm local synthesis. These files must accompany every Pip server deployment; the phone uses the Pip server's speech endpoint, not an external voice service.

Model source and licensing: https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/tree/1939ad2a8e416c0acfeecc08a694d14ef25f2231

The model binary is not yet committed by the remote editor. The setup command stores the actual assets in the project directory, not a transient download cache. The normal npm package dependencies are still required.
