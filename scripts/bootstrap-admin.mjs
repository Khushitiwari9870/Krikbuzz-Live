import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const API_BASE = process.env.KRIKBUZZ_API_BASE ?? "https://api-production-9ecb7637.up.railway.app/api";
const email = "khushitiwari9870@gmail.com";

const password = `Krikbuzz-${randomBytes(9).toString("base64url")}!`;
const signup = await fetch(`${API_BASE}/auth/signup`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email, password, name: "Khushi Tiwari" }),
});

if (signup.status === 201) {
  const payload = await signup.json();
  console.log(`admin account created, role=${payload.user.role}`);
  writeFileSync(
    "/home/z/my-project/.secrets/admin.env",
    `export ADMIN_EMAIL="${email}"\nexport ADMIN_PASSWORD="${password}"\n`,
    { mode: 0o600 },
  );
  console.log("credentials stored privately for the final report");
} else if (signup.status === 409) {
  console.log("admin account already exists");
} else {
  console.log(`signup status ${signup.status}: ${await signup.text()}`);
  process.exit(1);
}
