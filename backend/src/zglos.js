const REMEMBER_SECONDS = 180 * 86400;

// Tekst gracza trafia do bloku kodu, więc nie zadziałają w nim wzmianki, linki ani obrazki.
const plain = (text) => text.replace(/[`\r\n]/g, "'");

// Tworzy Issue z etykietą. To samo zgłoszenie drugi raz nie zakłada nowego.
export async function zglos({ category, answer, key }, env) {
  const cacheKey = `zgloszenie|${key}`;
  if (await env.CACHE.get(cacheKey)) return { ok: true };

  const response = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/issues`, {
    method: "POST",
    headers: {
      "Accept": "application/vnd.github+json",
      "Authorization": `Bearer ${env.GITHUB_TOKEN}`,
      "Content-Type": "application/json",
      "User-Agent": "kafejka-backend",
      "X-GitHub-Api-Version": "2022-11-28"
    },
    body: JSON.stringify({
      title: `Brakująca odpowiedź (${category.name})`,
      body: `Kategoria: \`${category.id}\`\nPytanie: ${category.question}\n\nOdpowiedź gracza:\n\`\`\`\n${plain(answer)}\n\`\`\`\n\nTo niezweryfikowane zgłoszenie z gry. Sprawdź hasło przed dodaniem do data.js.`,
      labels: ["brakująca odpowiedź"]
    })
  });
  if (!response.ok) throw new Error(`GitHub: ${response.status}`);
  await env.CACHE.put(cacheKey, "1", { expirationTtl: REMEMBER_SECONDS });
  return { ok: true };
}
