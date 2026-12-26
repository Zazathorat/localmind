# Field Notes: Running ML in the Browser with WebGPU (sample)

These are short explanatory notes written for the LocalMind demo.

## What WebGPU is

WebGPU is a modern browser API for talking to the GPU. Unlike WebGL, which was designed around drawing triangles, WebGPU exposes general-purpose compute shaders written in WGSL (the WebGPU Shading Language). It maps closely to native APIs such as Vulkan, Metal and Direct3D 12, so the browser can schedule work on the GPU with much less overhead.

## Why it is faster than WebGL for ML

With WebGL, machine-learning libraries had to disguise matrix math as texture-drawing operations, encoding tensors as images and running fragment shaders. That works, but it wastes memory bandwidth and makes features like shared workgroup memory impossible. WebGPU compute shaders can read and write storage buffers directly, use workgroup shared memory for tiled matrix multiplication, and on supported hardware use 16-bit floats through the shader-f16 extension. In practice that makes transformer inference several times faster than the WebGL path on the same machine.

## Quantisation

A 1-billion-parameter model stored in 32-bit floats needs about 4 GB. Quantising the weights to 4 bits (formats such as q4f16, meaning 4-bit weights with 16-bit activations) brings that down to well under 1 GB, which fits on integrated laptop GPUs. Quality drops only slightly for small instruct models, and decode speed often improves because token generation is limited by memory bandwidth rather than arithmetic.

## Prefill versus decode

LLM inference has two phases. Prefill processes the whole prompt in parallel and is compute-bound, so it runs at hundreds or thousands of tokens per second. Decode generates one token at a time and is memory-bandwidth-bound: every new token requires reading all the model weights once. That is why decode tokens-per-second is the number users feel, and why smaller or more aggressively quantised models stream faster.

## Retrieval-augmented generation

Small models do not know the contents of your private documents, and they hallucinate when asked. Retrieval-augmented generation (RAG) fixes this by splitting documents into chunks, converting each chunk into an embedding vector, and at question time retrieving the chunks whose vectors are most similar to the question's vector. Those chunks are pasted into the prompt as context, and the model is told to answer only from them and cite them. Cosine similarity — the dot product of two unit-length vectors — is the standard similarity measure for sentence embeddings.

## Browser storage and caching

Model weights are cached using the Cache API or IndexedDB, so the large download happens only once per browser profile. Browsers enforce storage quotas that depend on free disk space; if a site exceeds its quota, the browser may evict its data. Calling navigator.storage.persist() asks the browser to keep the data unless the user clears it.

## Browser support

WebGPU ships by default in Chrome and Edge 113+ on Windows, macOS and ChromeOS, in Chrome on Android 12+ with recent GPUs, and in Safari 26 on Apple platforms. Firefox has shipped WebGPU on Windows and continues to roll it out to other platforms. When WebGPU is missing, libraries such as transformers.js can fall back to WebAssembly on the CPU, which is slower but works everywhere.
