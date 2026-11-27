"""Génère la paire de clés VAPID des notifications push et l'ajoute à backend/.env (aucun compte nécessaire)."""
import base64
from pathlib import Path

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec

key = ec.generate_private_key(ec.SECP256R1())
b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()  # noqa: E731
private = b64(key.private_numbers().private_value.to_bytes(32, "big"))
public = b64(key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint))

env = Path(__file__).resolve().parent.parent / ".env"
lines = [l for l in (env.read_text(encoding="utf-8").splitlines() if env.exists() else [])
         if not l.startswith(("GP_VAPID_PUBLIC=", "GP_VAPID_PRIVATE="))]
lines += [f"GP_VAPID_PUBLIC={public}", f"GP_VAPID_PRIVATE={private}"]
env.write_text("\n".join(lines) + "\n", encoding="utf-8")
print(f"Clés VAPID écrites dans {env}")
