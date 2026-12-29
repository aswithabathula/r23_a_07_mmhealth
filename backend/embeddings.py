"""Turns images and text into vectors with BiomedCLIP.
Vectors are L2-normalised float32, so inner product = cosine similarity."""
import numpy as np
from PIL import Image

from . import config


class BiomedCLIPEmbedder:
    name = "biomedclip"
    HUB = "hf-hub:microsoft/BiomedCLIP-PubMedBERT_256-vit_base_patch16_224"

    def __init__(self):
        import open_clip
        import torch
        self._torch = torch
        self.model, self.preprocess = open_clip.create_model_from_pretrained(self.HUB)
        self.tokenizer = open_clip.get_tokenizer(self.HUB)
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        self.model.to(self.device).eval()

    def embed_image(self, img: Image.Image):
        x = self.preprocess(img.convert("RGB")).unsqueeze(0).to(self.device)
        with self._torch.no_grad():
            f = self.model.encode_image(x)
            f = f / f.norm(dim=-1, keepdim=True)
        return f[0].cpu().numpy().astype("float32")

    def embed_images(self, imgs):
        """Batch version: much faster than one image at a time."""
        x = self._torch.stack([self.preprocess(i.convert("RGB")) for i in imgs]).to(self.device)
        with self._torch.no_grad():
            f = self.model.encode_image(x)
            f = f / f.norm(dim=-1, keepdim=True)
        return f.cpu().numpy().astype("float32")

    def embed_text(self, texts):
        tok = self.tokenizer(list(texts), context_length=256).to(self.device)
        with self._torch.no_grad():
            f = self.model.encode_text(tok)
            f = f / f.norm(dim=-1, keepdim=True)
        return f.cpu().numpy().astype("float32")


_cache = {}


def get_embedder():
    name = config.EMBEDDER
    if name not in _cache:
        _cache[name] = BiomedCLIPEmbedder()
    return _cache[name]
