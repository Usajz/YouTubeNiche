// Ta sama baza, z której korzysta gra. Dzięki temu treść pytania nigdy nie pochodzi od gracza.
import categories from "../../data.js";

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const normalize = (text) => text.toLowerCase().replace(/ł/g, "l").normalize("NFD")
  .replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// Zwraca { category, answer, key } albo rzuca ApiError 400.
export async function readGuess(request) {
  const text = await request.text();
  if (text.length > 1000) throw new ApiError(413, "Za długie zapytanie.");
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new ApiError(400, "Nieprawidłowe dane.");
  }
  const category = categories.find((entry) => entry.id === body?.category);
  const answer = typeof body?.answer === "string" ? body.answer.replace(/\s+/g, " ").trim() : "";
  if (!category || answer.length > 80 || normalize(answer).length < 2) throw new ApiError(400, "Sprawdź kategorię i odpowiedź.");
  return { category, answer, key: `${category.id}|${normalize(answer)}` };
}
