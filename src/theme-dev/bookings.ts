/**
 * Preview twin of web-base booking plugins: the public `metaobjects` drop and
 * the `/api/public/bookings/{kind}` rules (addons-rs/src/booking). Bookings are
 * kept in memory and vanish when the server stops.
 */
import crypto from "node:crypto";
import { BOOKING_RESOURCE_OBJECTS, type DemoRecord } from "../vendor/demo/demoPackage.js";

/** Fields web-base marks public, per object. Anything else never reaches Liquid. */
const PUBLIC_FIELDS: Record<(typeof BOOKING_RESOURCE_OBJECTS)[number], { name: string; fields: string[] }> = {
  course_classes: { name: "Lớp học", fields: ["name", "image", "description", "startDate", "price", "capacity"] },
  course_lessons: { name: "Bài học", fields: ["name", "classId", "position"] },
  hotel_room_types: { name: "Loại phòng", fields: ["name", "image", "description", "price", "capacity", "maxGuests"] },
  restaurant_slots: { name: "Khung giờ", fields: ["name", "capacity"] },
};
const PUBLIC_RECORDS_LIMIT = 100;

export function bookingMetaobjects(records: Record<string, DemoRecord[]>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const slug of BOOKING_RESOURCE_OBJECTS) {
    const rows = (records[slug] ?? []).slice(0, PUBLIC_RECORDS_LIMIT);
    if (rows.length === 0) continue;
    const { name, fields } = PUBLIC_FIELDS[slug];
    const values = rows.map((r) => ({
      ...Object.fromEntries(fields.filter((k) => r.data[k] !== undefined).map((k) => [k, r.data[k]])),
      id: r.entityId,
    }));
    out[slug] = { type: slug, name, values_count: values.length, values };
  }
  return out;
}

type Kind = "course" | "hotel" | "restaurant";
const RESOURCE: Record<Kind, string> = { course: "course_classes", hotel: "hotel_room_types", restaurant: "restaurant_slots" };
type Booking = { resourceId: string; phone: string; from: string; to: string; quantity: number; guests: number };
const booked: Record<Kind, Booking[]> = { course: [], hotel: [], restaurant: [] };

export type BookingResult = { status: number; body: Record<string, unknown> };

class Rejected extends Error {
  constructor(message: string, readonly status = 422) {
    super(message);
  }
}

const day = (offset: number, from = new Date()) =>
  new Date(Date.parse(from.toISOString().slice(0, 10)) + offset * 86_400_000).toISOString().slice(0, 10);
const date = (raw: unknown, field: string): string => {
  const s = String(raw ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s)) || day(0, new Date(s)) !== s) {
    throw new Rejected(`${field} must be YYYY-MM-DD.`);
  }
  return s;
};

/** Half-open `[from, to)`. A course has no dates, a restaurant booking is one day. */
function span(kind: Kind, req: Record<string, unknown>): { from: string; to: string } {
  if (kind === "course") return { from: "", to: "" };
  const from = date(req.checkIn && kind === "hotel" ? req.checkIn : req.date, kind === "hotel" ? "checkIn" : "date");
  let to = day(1, new Date(from));
  if (kind === "hotel") {
    to = date(req.checkOut, "checkOut");
    if (to <= from || to > day(30, new Date(from))) throw new Rejected("checkOut must be 1 to 30 nights after checkIn.");
  }
  if (from < day(0) || from > day(730)) throw new Rejected("Date is in the past or too far ahead.");
  return { from, to };
}

function remaining(kind: Kind, resource: Record<string, unknown>, id: string, stay: { from: string; to: string }): number {
  const capacity = Number(resource.capacity) || 0;
  const rows = booked[kind].filter((b) => b.resourceId === id);
  if (kind === "course") return Math.max(0, capacity - rows.length);
  if (kind === "restaurant") {
    return Math.max(0, capacity - rows.filter((b) => b.from === stay.from).reduce((n, b) => n + b.guests, 0));
  }
  let peak = 0;
  for (let night = stay.from; night < stay.to; night = day(1, new Date(night))) {
    peak = Math.max(peak, rows.filter((b) => b.from <= night && night < b.to).reduce((n, b) => n + b.quantity, 0));
  }
  return Math.max(0, capacity - peak);
}

/** `availability` reads `req` from the query string, `book` from the body. */
export function handleBooking(
  action: "availability" | "book",
  kind: Kind,
  req: Record<string, unknown>,
  metaobjects: Record<string, unknown>,
): BookingResult {
  try {
    const id = String(req.resourceId ?? "").trim();
    const drop = metaobjects[RESOURCE[kind]] as { values?: Array<Record<string, unknown>> } | undefined;
    const resource = drop?.values?.find((v) => v.id === id);
    if (!resource) throw new Rejected(`Record ${id} not found.`, 404);
    if (action === "availability") return { status: 200, body: { remaining: remaining(kind, resource, id, span(kind, req)) } };

    const name = String(req.name ?? "").trim();
    if (!name || name.length > 120) throw new Rejected("name is required (max 120 characters).");
    const phone = String(req.phone ?? "").replace(/[ .\-()]/g, "");
    if (!/^\+?\d{8,15}$/.test(phone)) throw new Rejected("phone must contain 8 to 15 digits.");
    const email = String(req.email ?? "").trim();
    if (email && !/^[^<> "@]+@[^<> "@]+\.[^<> "@]+$/.test(email)) throw new Rejected("email is invalid.");
    if (String(req.note ?? "").length > 1000) throw new Rejected("note is too long (max 1000 characters).");
    const int = (raw: unknown) => (raw == null || String(raw).trim() === "" ? 1 : Number(raw));
    const quantity = int(req.quantity);
    const guests = int(req.guests);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10 || !Number.isInteger(guests) || guests < 1 || guests > 50) {
      throw new Rejected("quantity must be 1 to 10 and guests 1 to 50.");
    }
    const stay = span(kind, req);
    const free = remaining(kind, resource, id, stay);
    const wanted = kind === "hotel" ? quantity : kind === "restaurant" ? guests : 1;
    if (wanted > free) throw new Rejected(`Not enough availability: ${free} left.`, 409);
    if (kind === "course" && booked.course.some((b) => b.resourceId === id && b.phone === phone)) {
      throw new Rejected("This phone number is already enrolled.", 409);
    }
    const maxGuests = Number(resource.maxGuests) || 0;
    if (kind === "hotel" && maxGuests > 0 && guests > maxGuests * quantity) {
      throw new Rejected("Too many guests for the rooms selected.");
    }
    booked[kind].push({ resourceId: id, phone, ...stay, quantity, guests });
    return { status: 201, body: { success: true, id: crypto.randomUUID(), status: "pending" } };
  } catch (err) {
    if (err instanceof Rejected) return { status: err.status, body: { error: err.message } };
    throw err;
  }
}
