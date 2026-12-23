export type BusinessProfile = { id: string; name: string; city: string; address: string; phone: string; email: string; image: string; verified: boolean; category?: string; businessType?: string; secondaryPhone?: string; googlePlaceId?: string; latitude?: string; longitude?: string; timeFormat?: "12" | "24" };
export type BusinessProfileInput = Omit<BusinessProfile, "id" | "verified">;
export const defaultBusiness: BusinessProfile = {
  id: "aniq-studio-vizag", name: "Aniq Studio Vizag", city: "Vizag",
  address: "Door No: 54, 11-24/1, Krishna College Road, opp. Alliance Hotel Management College, Bhanu Nagar, Isukathota, Maddilapalem, Visakhapatnam, Andhra Pradesh 530022",
  phone: "7733884221", email: "aniqstudiovizag@gmail.com", image: "", verified: true,
};
export function validateBusinessProfile(input: BusinessProfileInput): BusinessProfileInput {
  const next = { name: input.name.trim(), city: input.city.trim(), address: input.address.trim(), phone: input.phone.trim(), email: input.email.trim(), image: input.image };
  if (!next.name || !next.city || !next.address) throw new Error("Enter the business name, city, and address.");
  if (next.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.email)) throw new Error("Enter a valid email address.");
  if (next.phone && (!/^[+\d\s()-]+$/.test(next.phone) || !/^\d{7,15}$/.test(next.phone.replace(/\D/g, "")))) throw new Error("Enter a valid contact number.");
  if (next.image && (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(next.image) || next.image.length > 1_500_000)) throw new Error("Choose a PNG, JPEG or WebP image up to 1 MB.");
  const extras: Partial<BusinessProfileInput> = {};
  for (const key of ["category", "businessType", "secondaryPhone", "googlePlaceId", "latitude", "longitude"] as const) {
    if (input[key] !== undefined) {
      if (typeof input[key] !== "string" || input[key].length > 200) throw new Error("Enter valid business " + key + ".");
      extras[key] = input[key].trim();
    }
  }
  if (extras.secondaryPhone && (!/^[+\d\s()-]+$/.test(extras.secondaryPhone) || !/^\d{7,15}$/.test(extras.secondaryPhone.replace(/\D/g, "")))) throw new Error("Enter a valid secondary contact number.");
  if (Boolean(extras.latitude) !== Boolean(extras.longitude)) throw new Error("Enter both latitude and longitude, or leave both empty.");
  for (const [key, limit] of [["latitude", 90], ["longitude", 180]] as const) if (extras[key] && (!/^-?\d+(?:\.\d+)?$/.test(extras[key]) || Math.abs(Number(extras[key])) > limit)) throw new Error("Enter a valid " + key + ".");
  if (input.timeFormat !== undefined) {
    if (!["12", "24"].includes(input.timeFormat)) throw new Error("Choose 12 or 24 hour time format.");
    extras.timeFormat = input.timeFormat;
  }
  return { ...next, ...extras };
}
