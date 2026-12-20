import os
from dotenv import load_dotenv

load_dotenv()


def is_cloudinary_configured() -> bool:
    if (os.getenv("CLOUDINARY_URL") or "").strip():
        return True
    return all(
        (os.getenv(k) or "").strip()
        for k in ("CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET")
    )


def upload_image_to_cloudinary(file_bytes: bytes, filename: str) -> dict:
    import cloudinary
    import cloudinary.uploader

    if not (os.getenv("CLOUDINARY_URL") or "").strip():
        cloudinary.config(
            cloud_name=os.getenv("CLOUDINARY_CLOUD_NAME", "").strip(),
            api_key=os.getenv("CLOUDINARY_API_KEY", "").strip(),
            api_secret=os.getenv("CLOUDINARY_API_SECRET", "").strip(),
            secure=True,
        )

    folder = (os.getenv("CLOUDINARY_FOLDER") or "prakash-cloth-store").strip()
    result = cloudinary.uploader.upload(
        file_bytes,
        folder=folder,
        resource_type="image",
        overwrite=False,
        unique_filename=True,
        quality="auto",
        fetch_format="auto",
    )
    return {
        "url": result["secure_url"],
        "public_id": result.get("public_id", ""),
        "storage": "cloudinary",
    }
