import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { NextResponse } from "next/server";
import { isCloudinaryConfigured, uploadImageToCloudinary } from "@/lib/cloudinary";
import { fetchFastApiFallback, getAdminBackendHeaders, verifyAdminHeaders } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif"]);
const ALLOWED_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

function hasValidImageMagicBytes(buf: Buffer): boolean {
  if (buf.length < 12) return false;
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng =
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isGif =
    buf.subarray(0, 6).toString("ascii") === "GIF87a" ||
    buf.subarray(0, 6).toString("ascii") === "GIF89a";
  const isWebp =
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP";
  return isJpeg || isPng || isGif || isWebp;
}

export async function POST(req: Request) {
  if (!verifyAdminHeaders(req)) {
    return NextResponse.json({ detail: "Invalid admin email or password" }, { status: 401 });
  }

  const formData = await req.formData();
  const file = formData.get("file");
  if (!file || !(file instanceof File)) {
    return NextResponse.json({ detail: "No file uploaded" }, { status: 400 });
  }

  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ detail: "Image file must be under 5 MB" }, { status: 400 });
  }

  const rawExt = path.extname(file.name || "").toLowerCase();
  if (!ALLOWED_EXTS.has(rawExt)) {
    return NextResponse.json(
      { detail: "Only JPG, PNG, WEBP, and GIF images are allowed" },
      { status: 400 }
    );
  }
  if (file.type && !ALLOWED_MIMES.has(file.type.toLowerCase())) {
    return NextResponse.json({ detail: "Invalid image MIME type" }, { status: 400 });
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  if (!hasValidImageMagicBytes(bytes)) {
    return NextResponse.json(
      { detail: "Uploaded file failed image signature verification" },
      { status: 400 }
    );
  }

  // Primary: direct signed upload to Cloudinary CDN from Next.js
  if (isCloudinaryConfigured()) {
    try {
      const uploaded = await uploadImageToCloudinary(file);
      return NextResponse.json(uploaded);
    } catch (err) {
      return NextResponse.json(
        { detail: err instanceof Error ? err.message : "Cloudinary upload failed" },
        { status: 502 }
      );
    }
  }

  // Secondary: FastAPI /api/upload
  const forwardFd = new FormData();
  forwardFd.append("file", file);
  const fastapiRes = await fetchFastApiFallback("/api/upload", {
    method: "POST",
    headers: getAdminBackendHeaders(),
    body: forwardFd,
  });
  if (fastapiRes?.ok) {
    return NextResponse.json(await fastapiRes.json());
  }

  // Fallback: save locally into public/uploads
  const filename = `prod-${Date.now()}-${crypto.randomUUID().slice(0, 6)}${rawExt}`;
  const uploadsDir = path.join(process.cwd(), "public", "uploads");
  await fs.mkdir(uploadsDir, { recursive: true });
  await fs.writeFile(path.join(uploadsDir, filename), bytes);

  return NextResponse.json({ url: `/uploads/${filename}`, storage: "local" });
}
