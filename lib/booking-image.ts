/** Resize locally before storing a photo in the existing, size-limited snapshot. */
export async function prepareBookingImage(file: File, logo = false): Promise<string> {
  if (!(logo ? ["image/jpeg", "image/png"] : ["image/jpeg", "image/png", "image/webp"]).includes(file.type) || file.size > 5_000_000) throw new Error(logo ? "Choose a square PNG or JPEG logo under 5 MB, at least 240×240 pixels." : "Choose a JPG, PNG or WebP image under 5 MB.");
  const source = URL.createObjectURL(file);
  try {
    const image = new Image(); image.src = source; await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("This image could not be decoded.");
    if (logo && (image.naturalWidth !== image.naturalHeight || image.naturalWidth < 240 || image.naturalHeight < 240)) throw new Error("The logo must be square and at least 240×240 pixels.");
    const canvas = document.createElement("canvas"), context = canvas.getContext("2d");
    if (!context) throw new Error("Your browser could not prepare this image.");
    for (const size of [logo ? 320 : 1280, logo ? 240 : 960, logo ? 160 : 640]) {
      const scale = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.fillStyle = "white"; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.85, 0.7, 0.5]) { const data = canvas.toDataURL("image/jpeg", quality); if (data.length <= 150_000) return data; }
    }
    throw new Error("This photo is too detailed to fit the booking gallery. Try a smaller image.");
  } catch (error) { throw error instanceof Error ? error : new Error("Could not read this image."); }
  finally { URL.revokeObjectURL(source); }
}
