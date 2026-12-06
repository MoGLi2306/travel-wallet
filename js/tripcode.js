/* ================= short trip code =================
   An 8-digit code friends can type to join a trip. The code is not the trip key: it unlocks a small doc
   trips/{codePath} that holds the trip key, encrypted. Both that doc's address and its key are derived from
   the code with PBKDF2 (slow on purpose), so every guess costs time. Any member can replace the code;
   the old doc is then emptied (the rules do not allow deletes). The code itself travels in the trip meta,
   so every member can see and share it. */
const CODE_ITER = 200000;
const newCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e8).padStart(8, "0");
const fmtCode = c => c.slice(0, 4) + " " + c.slice(4);
// "4829 1037", "4829-1037" or "48291037", alone or inside a longer message
const codeFrom = txt => { const m = String(txt || "").match(/(?:^|\D)(\d{4})[\s-]?(\d{4})(?!\d)/); return m && m[1] + m[2]; };

async function codeCrypto(code){
  const base = await crypto.subtle.importKey("raw", TE.encode(code), "PBKDF2", false, ["deriveBits"]);
  const bits = async salt => new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2", hash:"SHA-256", salt:TE.encode(salt), iterations:CODE_ITER}, base, 256));
  const path = "c" + Array.from((await bits("tw-code-path")).slice(0, 16), b => b.toString(16).padStart(2, "0")).join("");
  const ck = await crypto.subtle.importKey("raw", await bits("tw-code-key"), "AES-GCM", false, ["encrypt", "decrypt"]);
  return {path, ck};
}
const codeDoc = async path => { const d = await fsReq("GET", `trips/${path}`); return d && d.fields && d.fields.c && d.fields.c.stringValue || ""; };

// Creates a fresh code for the trip (replacing the old one) and returns it.
async function makeCode(t){
  for (let i = 0; i < 5; i++){
    const code = newCode(), {path, ck} = await codeCrypto(code);
    if (await codeDoc(path)) continue; // already used by another trip
    await fsReq("POST", `${FSBASE()}:commit`, {writes:[await wr(ck, `trips/${path}`, "code", {key:t.sync.key}, Date.now())]});
    if (t.code) await dropCode(t.code);
    t.code = code; touchMeta(t); save();
    return code;
  }
  throw new Error("לא הצלחתי ליצור קוד, נסה שוב");
}
async function dropCode(code){
  const {path} = await codeCrypto(code);
  await fsReq("POST", `${FSBASE()}:commit`, {writes:[{update:{name:FSNAME(`trips/${path}`), fields:{c:{stringValue:""}, u:{integerValue:String(Date.now())}}}}]}).catch(() => {});
}
// → the trip key, or null when the code is wrong or was replaced
async function keyFromCode(code){
  const {path, ck} = await codeCrypto(code), v = await codeDoc(path);
  if (!v) return null;
  const o = await unseal(ck, v, "code");
  return o && o.key || null;
}
