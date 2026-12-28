﻿﻿﻿﻿﻿// Ganti dengan URL Web App Apps Script (berakhiran /exec)
const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbx7BaH87ogbbpuKYctBx8k1lRjJd1yFM0SttL2hPoiqEj7y7mX90tNCidWPRY6lZl4v/exec";

const STATUS = ["Menolak","Ragu-ragu","Tertarik","Siap Ambil","SPK"];
const COL = {"Menolak":"#e11d48","Ragu-ragu":"#d97706","Tertarik":"#0284c7","Siap Ambil":"#059669","SPK":"#4f46e5"};
const KROSCEK_CHIPS = ["Komponen", "Papan komponen", "Gambangan", "Proses rakit", "Siap cek", "Lanjut kekurangan", "Sudah diambil"];
const HINT = {"Menolak":"Tidak mau.","Ragu-ragu":"Masih pikir-pikir.","Tertarik":"Mau, tapi belum berani ambil. Menunggu konfirmasi perajin.","Siap Ambil":"Sudah pasti, tinggal diambil.","SPK":"Sudah ambil / sudah SPK."};
const NEXT = {"Tertarik":"Siap Ambil","Siap Ambil":"SPK"};
const NEXT_LABEL = {"Tertarik":"Naikkan ke Siap Ambil","Siap Ambil":"Jadikan SPK"};
const HARI = ["Minggu","Senin","Selasa","Rabu","Kamis","Jumat","Sabtu"];
const FU_ST = ["Tertarik","Ragu-ragu"];

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmtTime = iso => { const d = new Date(iso); return isNaN(d) ? esc(iso) : d.toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short"}); };
const fmtDay = iso => { const d = new Date(iso); return isNaN(d) ? esc(iso) : d.toLocaleDateString("id-ID",{dateStyle:"medium"}); };
const badge = s => `<span class="badge" style="--c:${COL[s]||"#666"}">${esc(s)}</span>`;
const cleanPhotoId = v => {
  const s = String(v || "").trim();
  if (!s) return "";
  const m = s.match(/\/d\/([\w-]{10,})/) || s.match(/[?&]id=([\w-]{10,})/);
  const id = m ? m[1] : s;
  return /^[\w-]{10,}$/.test(id) ? id : "";
};
const cleanPhotoList = arr => {
  const seen = new Set(), out = [];
  (Array.isArray(arr) ? arr : String(arr || "").split(/[,\r\n]+/)).forEach(x => {
    const id = cleanPhotoId(x);
    if (id && !seen.has(id)) { seen.add(id); out.push(id); }
  });
  return out;
};
const normPhotos = list => (list || []).map(x => (x && x.foto ? { ...x, foto: cleanPhotoList(x.foto) } : x));
const thumb = (id, w) => `https://drive.google.com/thumbnail?id=${cleanPhotoId(id)}&sz=w${w}`;

// ----- Foto cadangan lewat Apps Script + cache (IndexedDB) -----
const PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const fotoMem = new Map(), badIds = new Set(), fotoQ = [], fotoWait = new Map();
let fotoRun = 0;

const idb = new Promise(res => { try{ const q = indexedDB.open("keliling-foto",1);
  q.onupgradeneeded = () => q.result.createObjectStore("f");
  q.onsuccess = () => res(q.result); q.onerror = () => res(null); }catch(e){ res(null); } });
const idbGet = id => idb.then(db => !db ? null : new Promise(res => { try{
  const q = db.transaction("f").objectStore("f").get(id); q.onsuccess = () => res(q.result||null); q.onerror = () => res(null); }catch(e){ res(null); } }));
const idbPut = (id, v) => idb.then(db => { if(db) try{ db.transaction("f","readwrite").objectStore("f").put(v,id); }catch(e){} });

// Perkecil ke 400px supaya ringan disimpan dan dimuat
const kecil = src => new Promise((ok,no) => { const i = new Image();
  i.onload = () => { const s = Math.min(1,400/Math.max(i.width,i.height)), c = document.createElement("canvas");
    c.width = Math.round(i.width*s); c.height = Math.round(i.height*s); c.getContext("2d").drawImage(i,0,0,c.width,c.height);
    ok(c.toDataURL("image/jpeg",.7)); };
  i.onerror = () => no(new Error("Foto tidak bisa dibaca.")); i.src = src; });

async function fetchFoto(id){
  let err;
  for(let i=0;i<3;i++){
    try{ return await kecil((await api({action:"foto",id})).data); }
    catch(e){ err = e; await new Promise(r => setTimeout(r, 800*(i+1))); }
  }
  throw err;
}
function pumpFoto(){
  while(fotoRun < 2 && fotoQ.length){
    const j = fotoQ.shift(); fotoRun++;
    fetchFoto(j.id).then(j.ok, j.no).finally(() => { fotoRun--; pumpFoto(); });
  }
}
function getFoto(id){
  if(fotoMem.has(id)) return Promise.resolve(fotoMem.get(id));
  if(fotoWait.has(id)) return fotoWait.get(id);
  const p = (async () => {
    let v = await idbGet(id);
    if(!v){ v = await new Promise((ok,no) => { fotoQ.push({id,ok,no}); pumpFoto(); }); idbPut(id, v); }
    fotoMem.set(id, v); return v;
  })().finally(() => fotoWait.delete(id));
  fotoWait.set(id, p); return p;
}
function pakaiCadangan(img){
  const id = cleanPhotoId(img.dataset.fid); if(!id || img.dataset.fb) return;
  img.dataset.fb = "1"; badIds.add(id); img.classList.add("ph-wait");
  getFoto(id).then(src => { img.src = src; img.classList.remove("ph-wait"); })
    .catch(() => { img.classList.remove("ph-wait"); img.classList.add("ph-fail"); img.dataset.fb = ""; img.title = "Foto gagal dimuat. Ketuk untuk coba lagi."; });
}
const FOTO_PUBLIK = true;   // samakan dengan FOTO_PUBLIK di Apps Script
const fimg = rawId => {
  const id = cleanPhotoId(rawId);
  if (!id) return "";
  const fb = !FOTO_PUBLIK || badIds.has(id);
  return `<img loading="lazy" data-fid="${id}" src="${fb ? PIXEL : thumb(id,300)}"${fb ? ' data-need="1"' : ""} alt="Foto">`;
};

document.addEventListener("error", e => { if(e.target.tagName==="IMG") pakaiCadangan(e.target); }, true);
document.addEventListener("click", e => { const i = e.target.closest("img.ph-fail");
  if(i){ e.preventDefault(); i.classList.remove("ph-fail"); pakaiCadangan(i); } }, true);
new MutationObserver(() => document.querySelectorAll("img[data-need]").forEach(i => { delete i.dataset.need; pakaiCadangan(i); }))
  .observe(document.body,{childList:true,subtree:true});
const mapUrl = r => (r.lat != null && r.lng != null) ? `https://www.google.com/maps?q=${r.lat},${r.lng}` : (/^https?:\/\//i.test(r.maps || "") ? r.maps : "");

let password = sessionStorage.getItem("pw") || "";
let D = [], K = [], S = [], A = [], cur = "dash", detailId = null, page = 1;

function toast(msg){ const t=document.createElement("div"); t.className="toast"; t.textContent=msg; document.body.appendChild(t); setTimeout(()=>t.remove(),2800); }

// ---------- Penyimpanan Lokal (Cache & Offline Queue) ----------
const CACHE_KEY = "keliling_data_cache_v2";
const QUEUE_KEY = "keliling_offline_queue_v2";

function loadFromLocalCache(){
  try{
    const raw = localStorage.getItem(CACHE_KEY);
    if(!raw) return false;
    const c = JSON.parse(raw);
    if(c && Array.isArray(c.D)){
      D = normPhotos(c.D || []); K = normPhotos(c.K || []); S = c.S || []; A = c.A || [];
      loaded = true;
      updateSyncStatus("synced");
      return true;
    }
  }catch(e){ console.warn("Cache lokal gagal dimuat:", e); }
  return false;
}

function saveToLocalCache(){
  try{ localStorage.setItem(CACHE_KEY, JSON.stringify({D, K, S, A, ts: Date.now()})); }
  catch(e){ console.warn("Gagal simpan cache lokal:", e); }
}

function updateSyncStatus(st){
  const el = $("syncBadge");
  if(!el) return;
  const q = getOfflineQueue();
  if(q.length > 0){
    el.className = "sync-badge pending";
    el.textContent = `Menunggu sinyal (${q.length} draft)`;
    return;
  }
  if(st === "syncing"){
    el.className = "sync-badge syncing";
    el.textContent = "Menyinkronkan data…";
  }else if(st === "offline"){
    el.className = "sync-badge pending";
    el.textContent = "Mode Offline (Data lokal)";
  }else{
    el.className = "sync-badge";
    if (typeof lastSyncTime !== 'undefined' && lastSyncTime) {
      const m = Math.floor((Date.now() - lastSyncTime) / 60000);
      el.textContent = m < 1 ? "Tersinkron barusan" : m < 60 ? "Sinkron " + m + " mnt lalu" : "Sinkron " + Math.floor(m/60) + " jam lalu";
    } else {
      el.textContent = "Data lokal aktif & siap";
    }
  }
}

function getOfflineQueue(){
  try{ return JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]"); }catch(e){ return []; }
}
function setOfflineQueue(q){
  try{ localStorage.setItem(QUEUE_KEY, JSON.stringify(q)); }catch(e){}
  updateSyncStatus();
}
function addToOfflineQueue(item){
  const q = getOfflineQueue(); q.push(item); setOfflineQueue(q);
}

let draining = false;
async function drainOfflineQueue() {
  if (draining || !navigator.onLine) return;
  const q = getOfflineQueue();
  if (!q.length) return;
  draining = true;
  updateSyncStatus("syncing");
  const remaining = [];
  let count = 0;
  for (const item of q) {
    try {
      const p = item.payload;
      if (p.fotoBaru && p.fotoBaru.length) {
        p.foto = [...(p.foto || [])];
        while (p.fotoBaru.length) {
          p.foto.push(
            (await api({ action: "upload", data: p.fotoBaru[0] })).id,
          );
          p.fotoBaru.shift(); // simpan progres: foto yang sudah naik tidak diunggah ulang
        }
      }
      delete p.fotoBaru;
      const res = await api(p);
      count++;
      if (item.tempId && res.rec) {
        if (item.kind === "kroscek") {
          const idx = K.findIndex((x) => x.id === item.tempId);
          if (idx >= 0) K[idx] = res.rec;
        } else {
          const idx = D.findIndex((x) => x.id === item.tempId);
          if (idx >= 0) D[idx] = res.rec;
        }
      }
    } catch (err) {
      remaining.push(item);
    }
  }
  setOfflineQueue(remaining);
  draining = false;
  if (count > 0) {
    saveToLocalCache();
    renderAll();
    toast(`${count} data offline berhasil disinkronkan ke server!`);
  }
  updateSyncStatus(remaining.length > 0 ? "pending" : "synced");
}
window.addEventListener("online", drainOfflineQueue);

const CID = (() => {
  try {
    let v = localStorage.getItem("keliling_cid");
    if (!v) {
      v =
        "c" + Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
      localStorage.setItem("keliling_cid", v);
    }
    return v;
  } catch (e) {
    return "anon";
  }
})();
async function api(payload) {
  if (!SCRIPT_URL.startsWith("https://script.google.com/"))
    throw new Error("SCRIPT_URL belum diisi.");
  const res = await fetch(SCRIPT_URL, {
    method: "POST",
    body: JSON.stringify({ ...payload, password, cid: CID }),
  });
  if (!res.ok) throw new Error("Server membalas error " + res.status);
  const data = await res.json();
  if (data.status !== "success")
    throw new Error(data.message || "Terjadi kesalahan.");
  return data;
}
async function busy(btn, fn) {
  if (btn.disabled) return;
  const t = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Memproses...";
  try {
    await fn();
  } finally {
    btn.disabled = false;
    btn.textContent = t;
  }
}

// ---------- Login ----------
function showApp() {
  $("loginSection").classList.add("hidden");
  $("mainSection").classList.remove("hidden");
  const hasCache = loadFromLocalCache();
  if (hasCache) {
    renderAll();
    muat(true); // sinkronisasi tenang di latar belakang tanpa layar loading
  } else {
    muat(false);
  }
}
$("loginBtn").onclick = () =>
  busy($("loginBtn"), async () => {
    $("loginErr").textContent = "";
    password = $("passInput").value;
    try {
      await api({ action: "login" });
      sessionStorage.setItem("pw", password);
      showApp();
    } catch (e) {
      password = "";
      $("loginErr").textContent = e.message;
    }
  });
$("passInput").onkeydown = (e) => {
  if (e.key === "Enter") $("loginBtn").click();
};
$("eyeBtn").onclick = () => {
  const p = $("passInput"),
    show = p.type === "password";
  p.type = show ? "text" : "password";
  $("eyeBtn").classList.toggle("on", show);
  $("eyeBtn").setAttribute(
    "aria-label",
    show ? "Sembunyikan password" : "Tampilkan password",
  );
};
$("logoutBtn").onclick = () => {
  if (
    getOfflineQueue().length &&
    !confirm(
      "Masih ada draft yang belum terkirim ke server. Draft tetap tersimpan dan akan dikirim saat login berikutnya, tapi salinan data lokal lain dihapus. Lanjut keluar?",
    )
  )
    return;
  sessionStorage.removeItem("pw");
  sessionStorage.removeItem("view");
  sessionStorage.removeItem("did");
  try {
    localStorage.removeItem(CACHE_KEY);
    localStorage.removeItem(AI_KEY);
    localStorage.removeItem(AI_QKEY);
  } catch (e) {}
  location.reload();
};

if ($("syncBtn"))
  $("syncBtn").onclick = () => {
    toast("Menyinkronkan data...");
    muat(false);
  };

let loaded = false,
  loading = false,
  loadErr = "";

const skeletonCards = (count = 3) =>
  Array.from({ length: count })
    .map(
      () => `
  <div class="sk-card">
    <div style="display:flex;justify-content:space-between;align-items:center">
      <div class="sk sk-title" style="width:45%"></div>
      <div class="sk" style="width:75px;height:20px;border-radius:99px"></div>
    </div>
    <div class="sk sk-line" style="width:65%"></div>
    <div class="sk sk-line" style="width:85%"></div>
    <div style="display:flex;gap:8px;margin-top:4px">
      <div class="sk" style="width:90px;height:28px;border-radius:8px"></div>
      <div class="sk" style="width:110px;height:28px;border-radius:8px"></div>
    </div>
  </div>
`,
    )
    .join("");

const skeletonStats = () => `
  <div class="sk-grid">
    ${Array.from({ length: 6 })
      .map(
        () => `
      <div class="sk-stat">
        <div class="sk sk-title" style="width:60%"></div>
        <div class="sk sk-num"></div>
      </div>
    `,
      )
      .join("")}
  </div>
`;

const statusBox = () =>
  loading || !loaded
    ? skeletonCards(3)
    : loadErr
      ? `<div class="card" style="text-align:center"><p class="err" style="margin:0 0 10px">Gagal memuat data: ${esc(loadErr)}</p><button data-act="reload">Coba lagi</button></div>`
      : "";

async function muat(silent = false) {
  if (loading) return;
  loading = true;
  if (!silent) {
    loadErr = "";
    renderAll();
  }
  updateSyncStatus("syncing");
  let err, r;
  for (let i = 0; i < 3; i++) {
    try {
      r = await api({ action: "list" });
      break;
    } catch (e) {
      err = e;
      if (/password/i.test(e.message) || i === 2) break;
      await new Promise((ok) => setTimeout(ok, 1200 * (i + 1)));
    }
  }
  loading = false;
  if (r) {
    const q0 = getOfflineQueue(),
      drafts = D.filter(
        (x) =>
          String(x.id).startsWith("draft_") &&
          q0.some((i) => i.tempId === x.id),
      ),
      kDrafts = K.filter(
        (x) =>
          String(x.id).startsWith("draft_k_") &&
          q0.some((i) => i.tempId === x.id),
      );
    D = normPhotos([...drafts, ...r.data]);
    K = normPhotos([...kDrafts, ...r.kroscek]);
    S = r.spk || [];
    A = r.ambil || [];
    loaded = true;
    loadErr = "";
    saveToLocalCache();
    lastSyncTime = Date.now();
    updateSyncStatus("synced");
    drainOfflineQueue();
  } else {
    if (loaded && D.length > 0) {
      updateSyncStatus("offline");
      if (!silent) toast("Mode offline: Menggunakan salinan data lokal");
    } else {
      loadErr = err ? err.message : "Terjadi kesalahan.";
      updateSyncStatus("offline");
    }
  }
  renderAll();
}

// ---------- Foto ----------
const compress = (f, stamp) =>
  new Promise((res, rej) => {
    const img = new Image(),
      u = URL.createObjectURL(f);
    img.onload = () => {
      const s = Math.min(1, 1280 / Math.max(img.width, img.height)),
        c = document.createElement("canvas");
      c.width = img.width * s;
      c.height = img.height * s;
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      if (stamp) stampFoto(c, stamp);
      URL.revokeObjectURL(u);
      res(c.toDataURL("image/jpeg", 0.75));
    };
    img.onerror = () => rej(new Error("Foto tidak bisa dibaca."));
    img.src = u;
  });
// ---------- Stempel foto kamera: nama + alamat + koordinat ----------
const cariLokasi = (ms) =>
  new Promise((ok) => {
    if (!navigator.geolocation) return ok(null);
    let done = false;
    const fin = (v) => {
      if (!done) {
        done = true;
        ok(v);
      }
    };
    setTimeout(() => fin(null), ms);
    navigator.geolocation.getCurrentPosition(
      (p) => fin({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => fin(null),
      { enableHighAccuracy: true, timeout: ms, maximumAge: 30000 },
    );
  });
const geoMem = new Map();
async function cariAlamat(lat, lng) {
  const k = lat.toFixed(4) + "," + lng.toFixed(4);
  if (geoMem.has(k)) return geoMem.get(k);
  try {
    const r = await Promise.race([
      api({ action: "geo", lat, lng }),
      new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 7000)),
    ]);
    const a = String(r.alamat || "").replace(/,\s*Indonesia$/i, "");
    if (a) geoMem.set(k, a);
    return a;
  } catch (e) {
    return "";
  }
}
async function buatStempel(c, job) {
  let g = job ? await job : null;
  const punyaSimpan = c.lat != null && c.lng != null;
  if (!g && !punyaSimpan) g = await cariLokasi(6000); // GPS sempat terhenti saat kamera terbuka, coba sekali lagi
  let lat = null,
    lng = null,
    src = "";
  if (g) {
    lat = g.lat;
    lng = g.lng;
    src = "GPS";
  } else if (punyaSimpan) {
    lat = Number(c.lat);
    lng = Number(c.lng);
    src = "Lokasi tersimpan";
  }
  const tglStr = new Date().toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const st = { nama: c.nama, alamat: "", koor: "", tgl: tglStr };
  if (lat != null) {
    st.koor = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
    st.alamat = await cariAlamat(lat, lng);
  }
  return st;
}
function stampFoto(c, s) {
  const g = c.getContext("2d"),
    W = c.width,
    fs = Math.max(14, Math.round(W / 38)),
    pad = Math.round(fs * 0.7),
    lh = Math.round(fs * 1.3);
  const wrap = (t, font, max) => {
    g.font = font;
    const lines = [];
    let cur = "";
    String(t)
      .split(/\s+/)
      .forEach((w) => {
        const x = cur ? cur + " " + w : w;
        if (g.measureText(x).width > W * 0.7 - pad && cur) {
          lines.push(cur);
          cur = w;
        } else cur = x;
      });
    if (cur) lines.push(cur);
    return lines.slice(0, max);
  };
  const fb = `bold ${fs}px sans-serif`,
    fn = `bold ${Math.round(fs * 0.85)}px sans-serif`,
    rows = [];
  if (s.tgl) rows.push({ t: s.tgl, f: fn });
  wrap(s.nama, fb, 2).forEach((t) => rows.push({ t, f: fb }));
  if (s.alamat) wrap(s.alamat, fn, 4).forEach((t) => rows.push({ t, f: fn }));
  if (s.koor) wrap(s.koor, fn, 2).forEach((t) => rows.push({ t, f: fn }));
  const h = rows.length * lh + pad * 2,
    top = c.height - h;
  g.shadowColor = "rgba(0,0,0,.9)";
  g.shadowBlur = Math.round(fs * 0.25);
  g.shadowOffsetX = 1;
  g.shadowOffsetY = 1;
  g.fillStyle = "#fff";
  g.textBaseline = "top";
  rows.forEach((r, i) => {
    g.font = r.f;
    g.fillText(r.t, pad, top + pad + i * lh);
  });
}

const photoHtml = (
  p,
) => `<div class="btn-row"><button type="button" class="btn-s" id="${p}cam">Ambil foto</button><button type="button" class="btn-s" id="${p}gal">Dari galeri</button></div>
<input type="file" accept="image/*" capture="environment" id="${p}fc" class="hidden"><input type="file" accept="image/*" multiple id="${p}fg" class="hidden"><div class="th" id="${p}prev"></div>`;
function initPhotos(p, initial = [], ctx = null) {
  let list = initial.map((x) => (typeof x === "string" ? { id: x } : x));
  const draw = () =>
    ($(p + "prev").innerHTML = list
      .map(
        (f, i) =>
          `<div class="ph">${f.data ? `<img src="${f.data}" alt="">` : fimg(f.id)}<button type="button" data-i="${i}" aria-label="Hapus foto">×</button></div>`,
      )
      .join(""));
  $(p + "prev").onclick = (e) => {
    const b = e.target.closest("button");
    if (b) {
      list.splice(+b.dataset.i, 1);
      draw();
    }
  };
  let gpsJob = null;
  $(p + "cam").onclick = () => {
    if (ctx) {
      if (!ctx().nama) return toast("Isi nama dulu sebelum ambil foto.");
      gpsJob = cariLokasi(8000); // GPS mulai dicari sambil kamera terbuka
    }
    $(p + "fc").click();
  };
  $(p + "gal").onclick = () => $(p + "fg").click();
  const addCam = async (e) => {
    const files = [...e.target.files];
    e.target.value = "";
    try {
      let st = null;
      if (ctx) {
        toast("Menambahkan stempel...");
        st = await buatStempel(ctx(), gpsJob);
      }
      for (const f of files) list.push({ data: await compress(f, st) });
    } catch (x) {
      toast(x.message);
    }
    gpsJob = null;
    draw();
  };
  const add = async (e) => {
    try {
      for (const f of e.target.files) list.push({ data: await compress(f) });
    } catch (x) {
      toast(x.message);
    }
    e.target.value = "";
    draw();
  };
  $(p + "fc").onchange = addCam;
  $(p + "fg").onchange = add;
  draw();
  return {
    count: () => list.length,
    items: () => list.slice(),
    async upload() {
      for (const f of list) {
        if (!f.id) {
          f.id = (await api({ action: "upload", data: f.data })).id;
          delete f.data;
        }
      }
      return list.map((f) => f.id);
    },
  };
}
const thumbs = (rawIds, dl) => {
  const ids = cleanPhotoList(rawIds);
  return ids.length
    ? `<div class="th">${ids.map((id) => `<div class="ph"><a href="${thumb(id, 1600)}" data-lb="${id}">${fimg(id)}</a>${dl ? `<button type="button" data-act="dlfoto" data-id="${id}" title="Unduh foto" aria-label="Unduh foto"><svg viewBox="0 0 24 24"><path d="M12 4v11"/><path d="m7.5 11 4.5 4.5 4.5-4.5"/><path d="M5 20h14"/></svg></button>` : ""}</div>`).join("")}</div>`
    : "";
};
// ---------- Simpan / bagikan file (aman untuk iOS & mode aplikasi) ----------
const isIOS =
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

// base64 -> File tanpa fetch/await, supaya izin ketukan di iOS tidak hilang
function dataToFile(data, name) {
  const [h, b] = String(data).split(",");
  const mime = (h.match(/:(.*?);/) || [])[1] || "image/jpeg";
  const bin = atob(b),
    u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new File([u], name, { type: mime });
}
// Unduh biasa lewat blob (Android/desktop). Tidak dipakai di iOS.
function unduhFile(file) {
  const u = URL.createObjectURL(file),
    a = document.createElement("a");
  a.href = u;
  a.download = file.name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 10000);
}
// Buka menu bagikan. Harus dipanggil langsung dari ketukan (tanpa await sebelumnya).
async function shareFiles(files, text) {
  if (navigator.canShare && navigator.canShare({ files })) {
    try {
      await navigator.share(text ? { files, text } : { files });
      return true;
    } catch (e) {
      if (e.name !== "AbortError")
        toast("Menu bagikan gagal dibuka. Coba lagi.");
      return false;
    }
  }
  toast("Perangkat ini belum mendukung simpan lewat menu bagikan.");
  return false;
}
async function simpanFoto(id) {
  const name = `foto_${id}.jpg`;
  if (!isIOS) {
    unduhFile(dataToFile(await besar(id), name));
    return;
  }
  // iOS: foto harus sudah siap di memori, baru menu bagikan dibuka ("Simpan Gambar")
  if (!bigMem.has(id)) {
    toast("Menyiapkan foto...");
    await besar(id);
    toast("Foto siap. Tekan tombol unduh sekali lagi.");
    return;
  }
  await shareFiles([dataToFile(bigMem.get(id), name)]);
}
async function simpanSemua(ids) {
  if (!isIOS) {
    for (const f of ids) {
      await simpanFoto(f);
      await new Promise((ok) => setTimeout(ok, 350));
    }
    return;
  }
  if (!ids.every((id) => bigMem.has(id))) {
    toast("Menyiapkan foto...");
    for (const id of ids) await besar(id);
    toast("Foto siap. Tekan tombol unduh sekali lagi.");
    return;
  }
  await shareFiles(ids.map((id) => dataToFile(bigMem.get(id), `foto_${id}.jpg`)));
}

// ---------- Tampilan foto besar ----------
const bigMem = new Map(),
  lb = { ids: [], i: 0, tok: 0 };
async function besar(rawId) {
  const id = cleanPhotoId(rawId);
  if (!id) throw new Error("ID foto tidak valid.");
  if (bigMem.has(id)) return bigMem.get(id);
  let err;
  for (let n = 0; n < 3; n++) {
    try {
      const d = (await api({ action: "foto", id })).data;
      bigMem.set(id, d);
      if (bigMem.size > 30) bigMem.delete(bigMem.keys().next().value);
      return d;
    } catch (e) {
      err = e;
      await new Promise((r) => setTimeout(r, 700 * (n + 1)));
    }
  }
  throw err;
}
function lbShow() {
  const id = lb.ids[lb.i],
    tok = ++lb.tok,
    img = $("lbImg"),
    multi = lb.ids.length > 1;
  img.classList.add("hidden");
  $("lbMsg").textContent = "Memuat…";
  $("lbC").textContent = multi ? `${lb.i + 1} / ${lb.ids.length}` : "";
  $("lbP").classList.toggle("hidden", !multi);
  $("lbN").classList.toggle("hidden", !multi);
  besar(id)
    .then((src) => {
      if (tok !== lb.tok) return;
      img.src = src;
      img.classList.remove("hidden");
      $("lbMsg").textContent = "";
    })
    .catch(() => {
      if (tok === lb.tok)
        $("lbMsg").textContent = "Foto gagal dimuat. Coba lagi nanti.";
    });
}
function lbOpen(ids, i) {
  lb.ids = ids;
  lb.i = i;
  $("lb").classList.add("on");
  document.documentElement.style.overflow = "hidden";
  lbShow();
}
function lbClose() {
  lb.tok++;
  $("lb").classList.remove("on");
  $("lbImg").removeAttribute("src");
  document.documentElement.style.overflow = "";
}
const lbGo = (d) => {
  if (lb.ids.length < 2) return;
  lb.i = (lb.i + d + lb.ids.length) % lb.ids.length;
  lbShow();
};
$("lbX").onclick = lbClose;
$("lbP").onclick = () => lbGo(-1);
$("lbN").onclick = () => lbGo(1);
$("lb").onclick = (e) => {
  if (e.target.id === "lb") lbClose();
};
$("lbDl").onclick = async () => {
  try {
    await simpanFoto(lb.ids[lb.i]); // foto sudah termuat di lightbox, jadi iOS langsung buka menu simpan
  } catch (err) {
    toast("Gagal: " + err.message);
  }
};
document.addEventListener("keydown", (e) => {
  if (!$("lb").classList.contains("on")) return;
  if (e.key === "Escape") lbClose();
  else if (e.key === "ArrowLeft") lbGo(-1);
  else if (e.key === "ArrowRight") lbGo(1);
});
let tx = null;
$("lb").addEventListener(
  "touchstart",
  (e) => {
    tx = e.touches[0].clientX;
  },
  { passive: true },
);
$("lb").addEventListener(
  "touchend",
  (e) => {
    if (tx == null) return;
    const dx = e.changedTouches[0].clientX - tx;
    tx = null;
    if (Math.abs(dx) > 60) lbGo(dx < 0 ? 1 : -1);
  },
  { passive: true },
);
document.addEventListener("click", (e) => {
  const a = e.target.closest("a[data-lb]");
  if (!a) return;
  e.preventDefault();
  const ids = [...a.closest(".th").querySelectorAll("a[data-lb]")].map(
    (x) => x.dataset.lb,
  );
  lbOpen(ids, Math.max(0, ids.indexOf(a.dataset.lb)));
});

async function bagikan(text, ids) {
  const pakai = ids.slice(0, 10);
  if (ids.length > 10)
    toast(
      `Maksimal 10 foto dapat dilampirkan otomatis. ${ids.length - 10} foto sisanya tidak ikut.`,
    );
  if (pakai.length && navigator.canShare) {
    // Tap pertama: siapkan foto. Tap kedua: menu bagikan (izin ketukan masih segar).
    if (!pakai.every((id) => bigMem.has(id))) {
      toast("Menyiapkan foto...");
      try {
        for (const id of pakai) await besar(id);
      } catch (e) {
        toast("Foto gagal dimuat: " + e.message);
        return;
      }
      toast("Foto siap. Tekan Bagikan sekali lagi.");
      return;
    }
    const files = pakai.map((id) =>
      dataToFile(bigMem.get(id), `foto_${id}.jpg`),
    );
    if (navigator.canShare({ files })) {
      try {
        await navigator.share({ text, files });
        return;
      } catch (e) {
        if (e.name === "AbortError") return;
      }
    }
  }
  if (pakai.length)
    toast("Foto tidak bisa dilampirkan otomatis di perangkat ini. Unduh foto lalu kirim manual.");
  const u = "https://wa.me/?text=" + encodeURIComponent(text);
  if (!window.open(u, "_blank")) window.location.href = u;
}

// ---------- Form (4 blok: Data klien, Status, Lokasi + foto rumah, Catatan) ----------
const formHtml = (p) => `<div class="form-grid">
<div class="blk"><h3>Data klien</h3>
  <label>Nama calon klien / toko *</label><input id="${p}nama" maxlength="100" placeholder="Contoh: Pak Budi">
  <label>Alamat</label><input id="${p}alamat" maxlength="200" placeholder="Desa / Kecamatan">
  <label>No HP / WA</label><input id="${p}hp" type="tel" inputmode="tel" placeholder="08123456789">
</div>
<div class="blk"><h3>Status</h3>
  <label>Pilih status</label>
  <div class="st-pills" id="${p}stPills">${STATUS.map((s) => `<button type="button" class="st-pill" data-st="${s}" style="--c:${COL[s]}">${s}</button>`).join("")}</div>
  <select id="${p}st" class="hidden">${STATUS.map((s) => `<option>${s}</option>`).join("")}</select>
  <p class="hint" id="${p}hint"></p>
  <div id="${p}wEst"><label>Estimasi kirim per minggu</label><input id="${p}est" maxlength="60" placeholder="Contoh: 5 dus"></div>
  <div id="${p}wFu"><label>Tanggal follow-up</label><input id="${p}fu" type="date"></div>
</div>
<div class="blk"><h3>Lokasi &amp; foto rumah</h3>
  <label>Lokasi (opsional)</label><input id="${p}mp" placeholder="Tempel link Google Maps">
  <button type="button" class="btn-s sm" id="${p}gps" style="margin-top:8px">Ambil lokasi saya sekarang</button><div class="hint" id="${p}gi"></div>
  <label>Foto (opsional)</label>${photoHtml(p)}
</div>
<div class="blk"><h3>Catatan</h3>
  <label>Catatan hasil obrolan</label><textarea id="${p}cat" rows="5" maxlength="800" placeholder="Tulis hasil kunjungan, kendala, atau kesepakatan..."></textarea>
</div>
</div>
<p class="err" id="${p}err"></p>`;

function initForm(p, r = {}) {
  const g = (id) => $(p + id);
  let lat = r.lat ?? null,
    lng = r.lng ?? null;
  g("nama").value = r.nama || "";
  g("alamat").value = r.alamat || "";
  g("hp").value = r.hp || "";
  g("st").value = r.status || "Tertarik";
  g("est").value = r.estimasi && r.estimasi !== "-" ? r.estimasi : "";
  g("fu").value = r.fu || "";
  g("mp").value = r.maps || "";
  g("cat").value = r.catatan || "";
  const sync = () => {
    const s = g("st").value;
    if (g("stPills")) {
      g("stPills")
        .querySelectorAll(".st-pill")
        .forEach((b) => b.classList.toggle("on", b.dataset.st === s));
    }
    g("wEst").classList.toggle(
      "hidden",
      !["Tertarik", "Siap Ambil", "SPK"].includes(s),
    );
    g("wFu").classList.toggle("hidden", !FU_ST.includes(s));
    g("hint").textContent = HINT[s];
  };
  g("st").onchange = sync;
  if (g("stPills")) {
    g("stPills").onclick = (e) => {
      const b = e.target.closest(".st-pill");
      if (!b) return;
      g("st").value = b.dataset.st;
      sync();
    };
  }
  sync();
  g("mp").oninput = () => {
    lat = lng = null;
    g("gi").textContent = "";
  };
  g("gps").onclick = () => {
    if (!navigator.geolocation)
      return toast("GPS tidak didukung di browser ini.");
    g("gi").textContent = "Mencari lokasi...";
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        lat = +pos.coords.latitude.toFixed(6);
        lng = +pos.coords.longitude.toFixed(6);
        g("mp").value = `https://www.google.com/maps?q=${lat},${lng}`;
        g("gi").textContent = "Lokasi berhasil diambil.";
      },
      () =>
        (g("gi").textContent =
          "Gagal mengambil lokasi. Izinkan akses lokasi di browser."),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };
  const ph = initPhotos(p, r.foto || [], () => ({
    nama: g("nama").value.trim(),
    lat,
    lng,
  }));
  return {
    isDirty: () =>
      Boolean(
        g("nama").value.trim() ||
          g("alamat").value.trim() ||
          g("hp").value.trim() ||
          g("mp").value.trim() ||
          g("cat").value.trim() ||
          ph.count() > 0,
      ),
    async collect() {
      g("err").textContent = "";
      const nama = g("nama").value.trim(),
        hp = g("hp").value.trim();
      if (!nama) throw new Error("Nama wajib diisi.");
      if (hp && !/^\+?[\d\s-]{8,16}$/.test(hp))
        throw new Error("No HP harus 8-16 angka.");
      const s = g("st").value;
      let foto = [],
        fotoBaru = [];
      try {
        foto = await ph.upload();
      } catch (e) {
        // Tidak ada sinyal: foto baru ikut antrean offline, simpan tidak digagalkan
        if (
          navigator.onLine &&
          !/fetch|network|offline|failed/i.test(e.message)
        )
          throw e;
        const it = ph.items();
        foto = it.filter((f) => f.id).map((f) => f.id);
        fotoBaru = it.filter((f) => !f.id && f.data).map((f) => f.data);
      }
      return {
        nama,
        alamat: g("alamat").value,
        hp,
        status: s,
        estimasi: ["Tertarik", "Siap Ambil", "SPK"].includes(s)
          ? g("est").value
          : "",
        fu: FU_ST.includes(s) ? g("fu").value : "",
        maps: g("mp").value.trim(),
        lat,
        lng,
        catatan: g("cat").value,
        foto,
        fotoBaru,
      };
    },
    err: (m) => (g("err").textContent = m),
  };
}

let FI,
  FE,
  editing = null;
function resetInput() {
  $("formInput").innerHTML = formHtml("i_");
  FI = initForm("i_");
}
$("saveBtn").onclick = () =>
  busy($("saveBtn"), async () => {
    try {
      const rec = await FI.collect();
      try {
        if (rec.fotoBaru && rec.fotoBaru.length)
          throw new Error("network: foto belum terunggah");
        const res = await api({ action: "save", ...rec });
        D.unshift(res.rec);
        saveToLocalCache();
        renderAll();
        toast("Data tersimpan");
        resetInput();
      } catch (netErr) {
        if (
          !navigator.onLine ||
          /fetch|network|offline|failed/i.test(netErr.message)
        ) {
          const tempId = "draft_" + Date.now().toString(36);
          const localRec = {
            id: tempId,
            waktu: new Date().toISOString(),
            nama: rec.nama,
            alamat: rec.alamat || "",
            hp: rec.hp || "",
            status: rec.status,
            estimasi: rec.estimasi || "-",
            catatan: rec.catatan || "",
            maps: rec.maps || "",
            lat: rec.lat || null,
            lng: rec.lng || null,
            foto: rec.foto || [],
            tglSpk: rec.status === "SPK" ? new Date().toISOString() : "",
            fu: rec.fu || "",
            fuDone: "",
            kHari: "",
            kNext: "",
          };
          D.unshift(localRec);
          saveToLocalCache();
          addToOfflineQueue({ payload: { action: "save", ...rec }, tempId });
          renderAll();
          toast(
            "Sinyal tidak ada: Tersimpan lokal di HP & otomatis terkirim saat online",
          );
          resetInput();
        } else {
          throw netErr;
        }
      }
    } catch (e) {
      FI.err(e.message);
    }
  });
function openEdit(r) {
  editing = r;
  $("mBody").innerHTML = formHtml("e_");
  FE = initForm("e_", r);
  $("modal").showModal();
}
$("mCancel").onclick = () => $("modal").close();
$("mSave").onclick = () =>
  busy($("mSave"), async () => {
    try {
      const rec = await FE.collect();
      if (rec.fotoBaru && rec.fotoBaru.length)
        throw new Error(
          "Foto belum bisa diunggah (koneksi bermasalah). Coba simpan lagi saat online.",
        );
      const res = await api({ action: "update", id: editing.id, ...rec });
      const idx = D.findIndex((x) => x.id === editing.id);
      if (idx >= 0) D[idx] = res.rec;
      saveToLocalCache();
      renderAll();
      $("modal").close();
      toast("Perubahan tersimpan");
    } catch (e) {
      FE.err(e.message);
    }
  });

const payload = (r) => ({
  id: r.id,
  nama: r.nama,
  alamat: r.alamat,
  hp: r.hp,
  status: r.status,
  estimasi: r.estimasi === "-" ? "" : r.estimasi,
  catatan: r.catatan,
  maps: r.maps,
  lat: r.lat,
  lng: r.lng,
  foto: r.foto,
  fu: r.fu,
});
async function promote(r) {
  const old = { ...r },
    st = NEXT[r.status];
  if (!st) return;
  if (st === "SPK") return openSpk(r.id, null, true);
  if (!confirm(`Ubah status "${r.nama}" menjadi ${st}?`)) return;
  r.status = st;
  renderAll();
  try {
    await api({ action: "update", ...payload(r) });
    saveToLocalCache();
    toast("Status diperbarui");
  } catch (e) {
    Object.assign(r, old);
    renderAll();
    toast("Gagal: " + e.message);
  }
}

// ---------- Follow-up: Sudah dikunjungi ----------
async function setFuDone(r, done) {
  const old = r.fuDone;
  r.fuDone = done ? todayStr() : "";
  renderAll();
  try {
    const res = await api({ action: "fuDone", id: r.id, done });
    r.fuDone = res.fuDone;
    saveToLocalCache();
    renderAll();
    toast(done ? "Ditandai sudah dikunjungi" : "Tanda dikunjungi dibatalkan");
  } catch (e) {
    r.fuDone = old;
    renderAll();
    toast("Gagal: " + e.message);
  }
}

// ---------- Rumus pengambilan (satu fungsi untuk layar, Excel, PDF) ----------
const sOf = (id) =>
  S.filter((s) => s.sid === id).sort((a, b) => a.mulai.localeCompare(b.mulai));
const ambilOf = (spkId) => A.filter((a) => a.spk === spkId);
function hitung(sp) {
  const L = ambilOf(sp.id),
    target = sp.target || 0,
    awal = L.filter((a) => a.jenis === "Cek awal"),
    ulang = L.filter((a) => a.jenis === "Cek ulang");
  const terangkut = L.reduce((n, a) => n + a.diambil, 0),
    ditolak = L.reduce((n, a) => n + a.ditolak, 0);
  const service =
    awal.reduce((n, a) => n + (a.siap - a.diambil - a.ditolak), 0) -
    ulang.reduce((n, a) => n + a.diambil + a.ditolak, 0);
  return {
    target,
    terangkut,
    ditolak,
    service,
    sisa: Math.max(0, target - terangkut),
    selesai: target > 0 && terangkut >= target,
    n: L.length,
  };
}
const statusSpk = (h) => (h.selesai ? "Selesai" : "Berjalan");
// Sejak kapan barang menunggu cek ulang (FIFO: cek ulang menghabiskan batch tertua dulu)
function umurService(sid) {
  let oldest = null;
  sOf(sid).forEach((sp) => {
    const L = ambilOf(sp.id)
        .slice()
        .sort((a, b) => a.tgl.localeCompare(b.tgl)),
      q = [];
    L.filter((a) => a.jenis === "Cek awal" && a.siap - a.diambil - a.ditolak > 0).forEach(
      (a) => q.push({ t: a.tgl, n: a.siap - a.diambil - a.ditolak }),
    );
    let o = L.filter((a) => a.jenis === "Cek ulang").reduce(
      (n, a) => n + a.diambil + a.ditolak,
      0,
    );
    while (o > 0 && q.length) {
      const u = Math.min(q[0].n, o);
      q[0].n -= u;
      o -= u;
      if (!q[0].n) q.shift();
    }
    if (q.length && (!oldest || q[0].t < oldest)) oldest = q[0].t;
  });
  return oldest;
}

// ---------- Tanggal ----------
const todayStr = () => {
  const d = new Date();
  return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
};
const dayDiff = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
const ld = (iso) => {
  const d = new Date(iso);
  return isNaN(d)
    ? ""
    : new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
};
const addDays = (s, n) => {
  const d = new Date(s + "T00:00:00");
  d.setDate(d.getDate() + n);
  return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
};
const dow = (s) => new Date(s + "T00:00:00").getDay();

// ---------- Jadwal kroscek (hari tetap mingguan, bebas pilih berapa hari) ----------
const runSpk = (sid) =>
  sOf(sid)
    .filter((s) => {
      const h = hitung(s);
      return !h.selesai && (h.target > 0 || s.selesai >= todayStr());
    })
    .pop();
function jadwalK(r) {
  const sp = runSpk(r.id);
  if (!sp) return null;
  const hari = (r.kHari || "")
      .split(",")
      .filter(Boolean)
      .map(Number)
      .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)),
    t = todayStr();
  const mon = addDays(t, -((dow(t) + 6) % 7)),
    kWeek = K.filter(
      (k) => k.sid === r.id && (!k.spk || k.spk === sp.id) && ld(k.waktu) >= mon,
    ),
    minggu = new Set(kWeek.map((k) => ld(k.waktu))).size;
  const hariIni = hari.includes(dow(t)),
    sudah = kWeek.some((k) => ld(k.waktu) === t);
  let next = "";
  for (let i = 1; i <= 7 && !next && hari.length; i++) {
    const c = addDays(t, i);
    if (hari.includes(dow(c))) next = c;
  }
  return { sp, hari, hariIni, sudah, next, minggu };
}
const jadwalTxt = (j) =>
  !j.hari.length
    ? "Hari kroscek belum diatur"
    : j.hariIni
      ? j.sudah
        ? "Kroscek hari ini sudah dilakukan"
        : "Kroscek hari ini"
      : `Tiap ${j.hari.map((h) => HARI[h]).join(", ")} · berikutnya ${fmtDay(j.next)}`;

// ---------- Tampilan ----------
const hpCell = (hp) => {
  const t = String(hp ?? "").replace(/^'/, "");
  let n = t.replace(/\D/g, "");
  if (!n) return "";
  n = n.startsWith("0") ? "62" + n.slice(1) : n.startsWith("8") ? "62" + n : n;
  return `<span class="hpw"><span class="hp">${esc(t)}</span><a class="abtn wb" href="https://wa.me/${n}" target="_blank" rel="noopener">Chat WA</a></span>`;
};
const mapBtns = (r) => {
  const u = mapUrl(r);
  if (!u) return "";
  return `<span class="hpw"><a class="abtn" href="${esc(u)}" target="_blank" rel="noopener">Buka di Maps</a><button type="button" class="btn-s sm" data-act="shareloc" data-id="${esc(r.id)}">Bagikan ke WA</button></span>`;
};

const mapMini = (r) => {
  const u = mapUrl(r);
  return u
    ? `<a class="abtn" data-act="maps" href="${esc(u)}" target="_blank" rel="noopener">Maps</a>`
    : "";
};

const card = (r) => `<div class="rec" style="--c:${COL[r.status]}">
  <div class="rh"><b>${esc(r.nama)}</b>${badge(r.status)}</div>
  <div class="muted">${fmtTime(r.waktu)}${r.alamat ? " · " + esc(r.alamat) : ""}</div>
  <div class="rl">${hpCell(r.hp)}${mapBtns(r)}</div>
  ${r.estimasi && r.estimasi !== "-" ? `<div>Estimasi/minggu: ${esc(r.estimasi)}</div>` : ""}
  ${r.fu ? `<div>Follow-up: ${fmtDay(r.fu)}${r.fuDone ? ` · <b>sudah dikunjungi ${fmtDay(r.fuDone)}</b>` : ""}</div>` : ""}
  ${r.catatan ? `<div class="note">${esc(r.catatan)}</div>` : ""}
  ${thumbs(r.foto)}
  <div class="acts">
    ${FU_ST.includes(r.status) && r.fu && !r.fuDone ? `<button class="sm" data-act="fudone" data-id="${esc(r.id)}">Sudah dikunjungi</button>` : ""}
    ${r.fuDone ? `<button class="btn-s sm" data-act="fuundo" data-id="${esc(r.id)}">Batalkan dikunjungi</button>` : ""}
    ${NEXT[r.status] ? `<button class="sm" data-act="promote" data-id="${esc(r.id)}">${NEXT_LABEL[r.status]}</button>` : ""}
    ${r.status === "SPK" ? `<button class="sm" data-act="detail" data-id="${esc(r.id)}">Buka halaman supplier</button>` : sOf(r.id).length || kOf(r.id).length ? `<button class="btn-s sm" data-act="detail" data-id="${esc(r.id)}">Riwayat SPK (${sOf(r.id).length})</button>` : ""}
    <button class="btn-s sm" data-act="edit" data-id="${esc(r.id)}">Edit</button>
    <button class="btn-d sm" data-act="del" data-id="${esc(r.id)}">Hapus</button>
  </div></div>`;

function inPeriod(rows) {
  const d = +$("period").value;
  if (!d) return rows;
  const min = Date.now() - d * 864e5;
  return rows.filter((r) => new Date(r.waktu) >= min);
}

// ---------- Jarak dari posisi saya ----------
let myPos = null;
const urut = { fu: "tgl", k: "tgl" };
function posisiSaya() {
  return new Promise((ok, no) => {
    if (myPos && Date.now() - myPos.t < 120000) return ok(myPos);
    if (!navigator.geolocation)
      return no(new Error("GPS tidak didukung di browser ini."));
    navigator.geolocation.getCurrentPosition(
      (p) => {
        myPos = {
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          t: Date.now(),
        };
        ok(myPos);
      },
      () =>
        no(
          new Error("Gagal mengambil lokasi. Izinkan akses lokasi di browser."),
        ),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  });
}
const jarakKm = (r) => {
  if (!myPos || r.lat == null || r.lng == null || r.lat === "" || r.lng === "")
    return null;
  const rad = Math.PI / 180,
    dLa = (Number(r.lat) - myPos.lat) * rad,
    dLn = (Number(r.lng) - myPos.lng) * rad,
    a =
      Math.sin(dLa / 2) ** 2 +
      Math.cos(myPos.lat * rad) *
        Math.cos(Number(r.lat) * rad) *
        Math.sin(dLn / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
};
const jarakInfo = (r) => {
  if (!myPos) return "";
  const k = jarakKm(r);
  return k == null
    ? " · lokasi belum ada"
    : " · " +
        (k < 1
          ? Math.round(k * 1000) + " m"
          : k.toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " km");
};
const urutDekat = (rows, w, get = (x) => x) =>
  urut[w] !== "jarak"
    ? rows
    : rows.slice().sort((a, b) => {
        const x = jarakKm(get(a)),
          y = jarakKm(get(b));
        return x == null ? (y == null ? 0 : 1) : y == null ? -1 : x - y;
      });
const urutBtn = (w) =>
  `<div class="acts" style="margin:0 0 6px"><button class="btn-s sm" data-act="urut" data-w="${w}">${urut[w] === "jarak" ? "Terdekat dulu · ketuk untuk urutan biasa" : "Urutkan terdekat"}</button></div>`;

let fuExpand = false;
function renderDash() {
  if ($("dashDate"))
    $("dashDate").textContent = new Date().toLocaleDateString("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  const rows = inPeriod(D),
    cnt = (s) => rows.filter((r) => r.status === s).length;
  $("stats").innerHTML =
    `<div class="stat go" data-go="riwayat"><span class="muted">Total klien</span><b>${rows.length}</b><small class="muted">${esc($("period").selectedOptions[0].textContent)}</small></div>` +
    STATUS.map(
      (s) =>
        `<div class="stat go" data-go="riwayat" data-st="${s}" style="--c:${COL[s]}"><span class="muted">${s}</span><b>${cnt(s)}</b><small class="muted">${rows.length ? Math.round((cnt(s) / rows.length) * 100) : 0}%</small></div>`,
    ).join("");
  $("barStatus").innerHTML =
    `<div class="seg">${STATUS.filter((s) => cnt(s) > 0)
      .map(
        (s) =>
          `<i data-go="riwayat" data-st="${s}" style="--c:${COL[s]};flex:${cnt(s)}" title="${s}: ${cnt(s)}"></i>`,
      )
      .join("")}</div>` +
    `<div class="seg-leg">${STATUS.map((s) => `<div class="lg" data-go="riwayat" data-st="${s}" style="--c:${COL[s]}"><i></i><span>${s}</span><b>${cnt(s)}</b></div>`).join("")}</div>`;

  // Akumulasi seluruh SPK (selesai + berjalan, termasuk banyak SPK per supplier)
  const spkValid = S.filter((sp) => D.some((r) => r.id === sp.sid));
  let totalTarget = 0,
    totalDikirim = 0,
    totalSisa = 0,
    totalSvc = 0,
    totalRej = 0,
    spkDoneCnt = 0,
    spkRunCnt = 0;
  spkValid.forEach((sp) => {
    const h = hitung(sp);
    totalTarget += h.target;
    totalDikirim += h.terangkut;
    totalSisa += h.sisa;
    totalSvc += h.service;
    totalRej += h.ditolak;
    if (h.selesai) spkDoneCnt++;
    else spkRunCnt++;
  });
  const pctGlobal = totalTarget
    ? Math.min(100, Math.round((totalDikirim / totalTarget) * 100))
    : 0;
  if ($("spkSumCnt")) $("spkSumCnt").textContent = `${spkValid.length} SPK`;
  if ($("spkSumSub"))
    $("spkSumSub").textContent = spkValid.length
      ? `${spkDoneCnt} selesai · ${spkRunCnt} berjalan · seluruh supplier`
      : "Belum ada data SPK";
  if ($("spkSum")) {
    $("spkSum").innerHTML = spkValid.length
      ? `<div class="spk-sum-grid">
          <div class="spk-sum-box brand"><span>Total Barang SPK</span><b>${totalTarget.toLocaleString("id-ID")}</b><small>pcs dari ${spkValid.length} SPK</small></div>
          <div class="spk-sum-box ok"><span>Sudah Dikirim</span><b>${totalDikirim.toLocaleString("id-ID")}</b><small>${pctGlobal}% terkirim</small></div>
          <div class="spk-sum-box"><span>Sisa Belum Dikirim</span><b>${totalSisa.toLocaleString("id-ID")}</b><small>pcs tersisa</small></div>
        </div>
        <div class="prog-head"><span class="muted">Progres pengiriman keseluruhan</span><b>${pctGlobal}%</b></div>
        <div class="hero-prog-track"><div class="hero-prog-fill" style="width:${pctGlobal}%"></div></div>
        <div class="hero-meta-pills">
          <span class="meta-chip">SPK Selesai: <b>${spkDoneCnt}</b></span>
          <span class="meta-chip">SPK Berjalan: <b>${spkRunCnt}</b></span>
          <span class="meta-chip${totalSvc > 0 ? " warn" : ""}">Di Service: <b>${totalSvc} pcs</b></span>
          <span class="meta-chip${totalRej > 0 ? " bad" : ""}">Ditolak: <b>${totalRej} pcs</b></span>
        </div>`
      : `<p class="muted">Belum ada data SPK yang tercatat.</p>`;
  }
  if ($("copySpkBtn")) {
    $("copySpkBtn").onclick = () => {
      if (!spkValid.length) return toast("Belum ada data SPK untuk disalin.");
      const lines = [
        `*Rekap Total Barang SPK* (${fmtDay(todayStr())})`,
        `• Total barang SPK: ${totalTarget} pcs (${spkValid.length} SPK: ${spkDoneCnt} selesai, ${spkRunCnt} berjalan)`,
        `• Sudah dikirim: ${totalDikirim} pcs (${pctGlobal}%)`,
        `• Sisa belum dikirim: ${totalSisa} pcs`,
        `• Di service: ${totalSvc} pcs | Ditolak: ${totalRej} pcs`,
        "",
        "*Rincian per Supplier:*",
      ];
      D.filter((r) => sOf(r.id).length > 0).forEach((r) => {
        const ss = sOf(r.id);
        const t = ss.reduce((a, s) => a + (s.target || 0), 0);
        const k = ss.reduce((a, s) => a + hitung(s).terangkut, 0);
        const sv = ss.reduce((a, s) => a + hitung(s).service, 0);
        lines.push(
          `- ${r.nama} (${ss.length} SPK): ${k}/${t} pcs${sv > 0 ? ` · service ${sv}` : ""}`,
        );
      });
      const txt = lines.join("\n");
      (navigator.clipboard
        ? navigator.clipboard.writeText(txt)
        : Promise.reject()
      ).then(
        () => toast("Rekap SPK disalin! Siap ditempel ke WA."),
        () => toast("Gagal menyalin otomatis."),
      );
    };
  }

  const today = todayStr();
  const fuToday = D.filter(
    (r) => r.fu && !r.fuDone && r.fu <= today && FU_ST.includes(r.status),
  );
  const kToday = D.filter((r) => r.status === "SPK")
    .map((r) => ({ r, j: jadwalK(r) }))
    .filter((x) => x.j && x.j.hari.length && x.j.hariIni && !x.j.sudah)
    .map((x) => x.r);
  const ruteHariIni = [
    ...fuToday,
    ...kToday.filter((kr) => !fuToday.some((fr) => fr.id === kr.id)),
  ];
  const ruteWithCoords = ruteHariIni.filter(
    (r) => r.lat != null && r.lng != null,
  );

  const routeBar = $("routeBar");
  if (routeBar) {
    if (ruteHariIni.length > 0) {
      routeBar.classList.remove("hidden");
      $("routeText").textContent =
        `${fuToday.length} follow-up · ${kToday.length} kroscek · ${ruteWithCoords.length} lokasi berkoordinat`;
      $("routeNum").textContent = ruteHariIni.length;
      if ($("openMapRouteBtn")) {
        $("openMapRouteBtn").onclick = () => {
          mapFilter = "today";
          mapShowRoute = true;
          mapFitKey = null;
          mapSig = "";
          syncMapControls();
          showView("peta");
        };
      }
      $("openRouteBtn").onclick = () => {
        if (!ruteWithCoords.length)
          return toast(
            "Belum ada lokasi kunjungan hari ini yang memiliki koordinat.",
          );
        const urutRute = myPos
          ? ruteWithCoords
              .slice()
              .sort((a, b) => (jarakKm(a) || 999) - (jarakKm(b) || 999))
          : ruteWithCoords;
        const MAXP = 10; // 1 tujuan + 9 waypoint = batas Google Maps
        const semua = urutRute.map((r) => `${r.lat},${r.lng}`);
        const pts = semua.slice(0, MAXP);
        if (semua.length > MAXP)
          toast(
            `Google Maps hanya memuat ${MAXP} titik per rute. ${semua.length - MAXP} titik sisanya tidak ikut.`,
          );
        let url = "";
        if (pts.length === 1) {
          url = `https://www.google.com/maps/dir/?api=1&destination=${pts[0]}`;
        } else {
          const dest = pts[pts.length - 1];
          const waypoints = pts.slice(0, pts.length - 1).join("|");
          url = `https://www.google.com/maps/dir/?api=1&destination=${dest}&waypoints=${waypoints}`;
        }
        setTimeout(
          () => {
            window.location.href = url;
          },
          semua.length > MAXP ? 1500 : 0,
        );
      };
    } else {
      routeBar.classList.add("hidden");
    }
  }

  const fuAll = urutDekat(
    D.filter((r) => r.fu && !r.fuDone && FU_ST.includes(r.status)).sort(
      (a, b) => a.fu.localeCompare(b.fu),
    ),
    "fu",
  );
  const fu = fuExpand ? fuAll : fuAll.slice(0, 6);
  $("fuList").innerHTML = fu.length
    ? urutBtn("fu") +
      fu
        .map(
          (r) =>
            `<div class="li go" data-go="riwayat" data-q="${esc(r.nama)}"><span class="li-main"><b>${esc(r.nama)}</b><span class="muted">${fmtDay(r.fu)}${r.fu < today ? " · terlambat" : ""}${jarakInfo(r)}</span>${badge(r.status)}</span><span class="li-acts">${mapMini(r)}<button class="sm" data-act="fudone" data-id="${esc(r.id)}">Sudah</button></span></div>`,
        )
        .join("") +
      (fuAll.length > 6
        ? `<button type="button" class="btn-s sm dash-more" data-act="fumore">${fuExpand ? "Tampilkan lebih ringkas" : `Lihat semua follow-up (${fuAll.length})`}</button>`
        : "")
    : `<p class="muted">Tidak ada follow-up yang menunggu. Isi tanggal follow-up di form klien.</p>`;

  const jk0 = D.filter((r) => r.status === "SPK")
    .map((r) => ({ r, j: jadwalK(r) }))
    .filter((x) => x.j && (!x.j.hari.length || (x.j.hariIni && !x.j.sudah)))
    .sort((a, b) => a.j.hari.length - b.j.hari.length);
  const jk = urutDekat(jk0, "k", (x) => x.r);
  $("kJadwal").innerHTML = jk.length
    ? urutBtn("k") +
      jk
        .map(
          (x) =>
            `<div class="li go" data-go="detail" data-id="${esc(x.r.id)}"><span><b>${esc(x.r.nama)}</b><br><span class="muted">${jadwalTxt(x.j)}${x.j.hari.length ? ` · minggu ini ${x.j.minggu} dari ${x.j.hari.length}` : ""}${jarakInfo(x.r)}</span></span><span>${x.j.hari.length ? `<span class="badge" style="--c:#c98400">Hari ini</span>` : `<span class="badge" style="--c:#5d6f75">Atur hari</span>`} ${mapMini(x.r)}</span></div>`,
        )
        .join("")
    : `<p class="muted">Tidak ada kroscek yang harus dilakukan hari ini.</p>`;

  const svAll = D.filter((r) => r.status === "SPK")
    .map((r) => ({
      r,
      n: sOf(r.id).reduce((a, s) => a + hitung(s).service, 0),
      t: umurService(r.id),
    }))
    .filter((x) => x.n > 0)
    .sort((a, b) => (a.t || "").localeCompare(b.t || ""));
  const sv = svAll.slice(0, 6);
  $("svcList").innerHTML = sv.length
    ? sv
        .map(
          (x) =>
            `<div class="li go" data-go="detail" data-id="${esc(x.r.id)}"><span><b>${esc(x.r.nama)}</b><br><span class="muted">${x.n} pcs · ${x.t ? Math.max(0, dayDiff(x.t, today)) : 0} hari menunggu cek ulang</span></span></div>`,
        )
        .join("")
    : `<p class="muted">Tidak ada barang yang menunggu cek ulang.</p>`;

  const dueAll = D.filter((r) => r.status === "SPK")
    .map((r) => ({ r, i: spkInfo(r.id) }))
    .filter((x) => x.i && !x.i.done && x.i.d <= 14)
    .sort((a, b) => a.i.d - b.i.d);
  const due = dueAll.slice(0, 6);
  $("spkDue").innerHTML = due.length
    ? due
        .map(
          (x) =>
            `<div class="li go" data-go="detail" data-id="${esc(x.r.id)}"><span><b>${esc(x.r.nama)}</b><br><span class="muted">${x.i.txt}</span></span><button class="sm" data-act="spknew" data-id="${esc(x.r.id)}">SPK baru</button></div>`,
        )
        .join("")
    : `<p class="muted">Tidak ada SPK yang jatuh tempo dalam 14 hari.</p>`;
  $("recent").innerHTML =
    D.slice(0, 6)
      .map(
        (r) =>
          `<div class="li go" data-go="riwayat" data-q="${esc(r.nama)}"><span><b>${esc(r.nama)}</b><br><span class="muted">${fmtTime(r.waktu)}</span></span>${badge(r.status)}</div>`,
      )
      .join("") || `<p class="muted">Belum ada data.</p>`;
  const setCnt = (id, n) => {
    const e = $(id);
    if (e) e.textContent = n;
  };
  setCnt(
    "fuCnt",
    D.filter((r) => r.fu && !r.fuDone && FU_ST.includes(r.status)).length,
  );
  setCnt("kjCnt", jk.length);
  setCnt("svcCnt", svAll.length);
  setCnt("dueCnt", dueAll.length);
  setCnt("bdDash", ruteHariIni.length || "");
  const spkAlertCnt = new Set([
    ...svAll.map((x) => x.r.id),
    ...dueAll.map((x) => x.r.id),
  ]).size;
  setCnt("bdSpk", spkAlertCnt || "");
}

let missFilter = "";
function syncRiwayatChips() {
  const st = $("stF") ? $("stF").value : "";
  if ($("riwayatStChips")) {
    $("riwayatStChips").innerHTML =
      `<button type="button" class="chip${!st ? " on" : ""}" data-rst="">Semua (${D.length})</button>` +
      STATUS.map(
        (s) =>
          `<button type="button" class="chip${st === s ? " on" : ""}" data-rst="${s}">${s} (${D.filter((r) => r.status === s).length})</button>`,
      ).join("");
  }
  if ($("riwayatMissChips")) {
    $("riwayatMissChips")
      .querySelectorAll("[data-miss]")
      .forEach((b) => b.classList.toggle("on", b.dataset.miss === missFilter));
  }
}

function filtered() {
  const q = $("q").value.toLowerCase().trim(),
    st = $("stF").value,
    tm = $("tglMulai") ? $("tglMulai").value : "",
    ts = $("tglSelesai") ? $("tglSelesai").value : "";
  return D.filter(
    (r) =>
      (!st || r.status === st) &&
      (!tm || ld(r.waktu) >= tm) &&
      (!ts || ld(r.waktu) <= ts) &&
      (!missFilter ||
        (missFilter === "hp" && !String(r.hp || "").trim()) ||
        (missFilter === "loc" && (r.lat == null || r.lng == null)) ||
        (missFilter === "foto" && !(r.foto && r.foto.length))) &&
      (!q ||
        [r.nama, r.alamat, r.hp, r.status, r.catatan]
          .join(" ")
          .toLowerCase()
          .includes(q)),
  );
}
function renderRiwayat() {
  syncRiwayatChips();
  const rows = filtered(),
    pp = +$("pp").value,
    pages = Math.max(1, Math.ceil(rows.length / pp));
  if (page > pages) page = pages;
  const s = (page - 1) * pp,
    slice = rows.slice(s, s + pp);
  $("list").innerHTML =
    (loaded ? "" : statusBox()) ||
    slice.map(card).join("") ||
    `<div class="card muted" style="text-align:center">${D.length ? "Tidak ada data yang cocok dengan filter." : "Belum ada data. Mulai dari menu Input."}</div>`;
  $("count").textContent = rows.length
    ? `Menampilkan ${s + 1}-${s + slice.length} dari ${rows.length} data`
    : "";
  $("pager").innerHTML =
    pages > 1
      ? `<button class="btn-s sm" data-act="pg" data-p="${page - 1}" ${page === 1 ? "disabled" : ""}>‹ Sebelumnya</button><span class="muted">Hal ${page} / ${pages}</span><button class="btn-s sm" data-act="pg" data-p="${page + 1}" ${page === pages ? "disabled" : ""}>Berikutnya ›</button>`
      : "";
}
function spkInfo(id) {
  const L = sOf(id);
  if (!L.length) return null;
  const active = L.filter((x) => !hitung(x).selesai);
  const s = active.length
    ? active.reduce((a, b) => (b.selesai < a.selesai ? b : a))
    : L.reduce((a, b) => (b.selesai > a.selesai ? b : a));
  const n = L.indexOf(s) + 1,
    d = dayDiff(todayStr(), s.selesai),
    h = hitung(s);
  const base =
    `SPK ke-${n} · ${fmtDay(s.mulai)} - ${fmtDay(s.selesai)}` +
    (h.target ? ` · ${h.terangkut}/${h.target} pcs` : "");
  return {
    s,
    n,
    d,
    h,
    done: h.selesai,
    txt: h.selesai
      ? base + " · selesai"
      : base +
        " · " +
        (d > 0
          ? `sisa ${d} hari`
          : d === 0
            ? "berakhir hari ini"
            : `terlambat ${-d} hari`),
  };
}
function kualitasSupplier(sid) {
  const spks = sOf(sid);
  if (!spks.length) return null;
  let totalLolos = 0,
    totalSvc = 0,
    totalRej = 0;
  spks.forEach((sp) => {
    const h = hitung(sp);
    totalLolos += h.terangkut;
    totalSvc += h.service;
    totalRej += h.ditolak;
  });
  const total = totalLolos + totalSvc + totalRej;
  if (total === 0) return null;
  const pLolos = Math.round((totalLolos / total) * 100);
  const pSvc = Math.round((totalSvc / total) * 100);
  const pRej = Math.max(0, 100 - pLolos - pSvc);
  return { total, totalLolos, totalSvc, totalRej, pLolos, pSvc, pRej };
}

function spkFiltered() {
  const q = ($("spkQ") ? $("spkQ").value : "").toLowerCase().trim();
  const sort = $("spkSort") ? $("spkSort").value : "due";
  let rows = D.filter((r) => r.status === "SPK");
  if (q)
    rows = rows.filter((r) =>
      [r.nama, r.alamat, r.hp].join(" ").toLowerCase().includes(q),
    );
  if (sort === "due") {
    rows = rows.sort((a, b) => {
      const f = (x) => {
        const i = spkInfo(x.id);
        return i ? (i.done ? 1e8 : i.d) : 1e9;
      };
      return f(a) - f(b);
    });
  } else if (sort === "nama") {
    rows = rows.sort((a, b) =>
      (a.nama || "").localeCompare(b.nama || "", "id"),
    );
  } else if (sort === "quality") {
    rows = rows.sort((a, b) => {
      const qa = kualitasSupplier(a.id),
        qb = kualitasSupplier(b.id);
      return (qb ? qb.pLolos : 0) - (qa ? qa.pLolos : 0);
    });
  }
  return rows;
}

function renderSpk() {
  const rows = spkFiltered();
  if ($("spkHeadMeta")) {
    const totSup = D.filter((r) => r.status === "SPK").length;
    $("spkHeadMeta").textContent = `${totSup} supplier · ${S.length} SPK`;
  }
  $("spkList").innerHTML =
    (loaded ? "" : statusBox()) ||
    rows
      .map((r) => {
        const i = spkInfo(r.id),
          c = i
            ? i.done
              ? "#1b7a4b"
              : i.d < 0
                ? "#b3372f"
                : i.d <= 7
                  ? "#c98400"
                  : "#1b7a4b"
            : "";
        const q = kualitasSupplier(r.id);
        const progPct =
          i && i.h.target > 0
            ? Math.min(100, Math.round((i.h.terangkut / i.h.target) * 100))
            : 0;
        const progHtml =
          i && i.h.target > 0
            ? `<div class="prog-box">
    <div class="prog-head">
      <span><b>Progres SPK ke-${i.n}:</b> ${i.h.terangkut}/${i.h.target} pcs (${progPct}%)</span>
      <span class="muted">${i.h.sisa > 0 ? `Sisa ${i.h.sisa}` : "Target tercapai"}${i.h.service > 0 ? ` · ${i.h.service} service` : ""}</span>
    </div>
    <div class="prog-track"><div class="prog-fill" style="width:${progPct}%"></div></div>
  </div>`
            : "";
        const qHtml = q
          ? `<div class="quality-box">
    <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:4px">
      <span><b>Kualitas Pengambilan:</b> ${q.pLolos}% Lolos (${q.totalLolos}/${q.total} pcs)</span>
      <span class="muted">${q.pSvc}% Service · ${q.pRej}% Retur</span>
    </div>
    <div class="quality-bar">
      <div class="q-lolos" style="width:${q.pLolos}%" title="${q.totalLolos} pcs lolos (${q.pLolos}%)"></div>
      <div class="q-svc" style="width:${q.pSvc}%" title="${q.totalSvc} pcs service (${q.pSvc}%)"></div>
      <div class="q-rej" style="width:${q.pRej}%" title="${q.totalRej} pcs retur (${q.pRej}%)"></div>
    </div>
  </div>`
          : "";
        return `<div class="rec" style="--c:${COL.SPK}">
    <div class="rh"><b>${esc(r.nama)}</b>${i ? `<span class="badge" style="--c:${c}">${i.txt}</span>` : `<span class="muted">Data SPK belum diisi</span>`}</div>
    <div class="rl">${hpCell(r.hp)}${mapBtns(r)}</div>
    ${r.alamat ? `<div class="muted">${esc(r.alamat)}</div>` : ""}
    <div class="muted">${sOf(r.id).length} SPK · ${K.filter((k) => k.sid === r.id).length} laporan kroscek</div>
    ${progHtml}
    ${qHtml}
    <div class="acts">${!i || i.done ? `<button class="sm" data-act="spknew" data-id="${esc(r.id)}">${i ? "SPK baru" : "Isi data SPK"}</button>` : ""}<button class="sm" data-act="detail" data-id="${esc(r.id)}">Buka halaman supplier</button></div></div>`;
      })
      .join("") ||
    `<div class="card muted" style="text-align:center">Belum ada supplier SPK. Naikkan klien berstatus Siap Ambil lewat tombol "Jadikan SPK".</div>`;
}

// ---------- Detail supplier, SPK, pengambilan, kroscek ----------
const kOf = (id) => K.filter((k) => k.sid === id);
const kOfSpk = (id) => K.filter((k) => k.spk === id);
const kLepas = (sid) =>
  K.filter(
    (k) => k.sid === sid && !S.some((s) => s.id === k.spk && s.sid === sid),
  ); // laporan lama tanpa SPK
const spkNo = (r, s) => sOf(r.id).findIndex((x) => x.id === s.id) + 1;
const evTxt = (a) => {
  if (a.jenis === "Cek awal") {
    const svc = Math.max(0, a.siap - a.diambil - a.ditolak);
    return (
      `siap ${a.siap}, diambil ${a.diambil}` +
      (a.ditolak > 0 ? `, ditolak ${a.ditolak}` : "") +
      (svc > 0 ? `, service ${svc}` : "")
    );
  }
  return `diambil ${a.diambil}, ditolak ${a.ditolak}`;
};

const kroscekItem = (k) => {
  const isDraft = String(k.id).startsWith("draft_k_");
  return `<div class="rec" style="--c:${COL.SPK}"> <div class="rh" style="flex-wrap:wrap"><b>${fmtDay(k.waktu)}${isDraft ? ' <span class="badge" style="--c:#c98400">Menunggu sinyal</span>' : ""}</b><span class="acts" style="margin:0">${isDraft ? "" : `<button class="btn-s sm" data-act="sharek" data-id="${esc(k.id)}">Bagikan ke WA</button>${k.foto.length ? `<button class="btn-s sm" data-act="kfoto" data-id="${esc(k.id)}">Unduh semua foto (${k.foto.length})</button>` : ""}<button class="btn-s sm" data-act="editk" data-id="${esc(k.id)}">Edit</button><button class="btn-d sm" data-act="delk" data-id="${esc(k.id)}">Hapus</button>`}</span></div>
  ${k.catatan ? `<div class="note">${esc(k.catatan)}</div>` : ""}${thumbs(k.foto, !isDraft)}</div>`;
};

const evHtml = (s) =>
  ambilOf(s.id)
    .slice()
    .sort((a, b) => b.tgl.localeCompare(a.tgl))
    .map(
      (a) =>
        `<div class="ev"><span>${fmtDay(a.tgl)} · <b>${a.jenis}</b> · ${evTxt(a)}${a.catatan ? `<br><span class="muted">${esc(a.catatan)}</span>` : ""}</span><span class="ev-acts"><button class="btn-s sm" data-act="ambiledit" data-id="${esc(a.id)}">Edit</button><button class="btn-d sm" data-act="ambildel" data-id="${esc(a.id)}">Hapus</button></span></div>`,
    )
    .join("");

const sgHtml = (h) =>
  h.target
    ? `<div class="sg"><div>Target<b>${h.target}</b></div><div>Terangkut<b>${h.terangkut}</b></div><div>Di service<b>${h.service}</b></div><div${h.ditolak > 0 ? ' class="bad"' : ""}>Ditolak<b>${h.ditolak}</b></div><div>Sisa target<b>${h.sisa}</b></div></div>`
    : `<p class="muted">Target belum diisi. Tekan Edit untuk mengisi target.</p>`;

const spkBd = (s, h) => {
  const last = spkInfo(s.sid)?.s;
  if (h.selesai || (s !== last && !h.target))
    return `<span class="badge" style="--c:#1b7a4b">Selesai</span>`;
  const d = dayDiff(todayStr(), s.selesai);
  return d < 0
    ? `<span class="badge" style="--c:#b3372f">Terlambat ${-d} hari</span>`
    : `<span class="badge" style="--c:#c98400">${d === 0 ? "Berakhir hari ini" : "Sisa " + d + " hari"}</span>`;
};

function spkSection(r) {
  const L = sOf(r.id);
  return (
    `<div class="card"><div class="rh"><h2 style="margin:0">Riwayat SPK (${L.length})</h2><button class="sm" data-act="spknew" data-id="${esc(r.id)}">+ SPK baru</button></div>` +
    (L.map((s, i) => {
      const h = hitung(s),
        nk = kOfSpk(s.id).length;
      return `<div class="spkb">
      <div class="rh"><b>SPK ke-${i + 1}</b>${spkBd(s, h)}</div>
      <div class="muted">${fmtDay(s.mulai)} - ${fmtDay(s.selesai)}${s.jumlah ? " · " + esc(s.jumlah) : ""}${s.catatan ? " · " + esc(s.catatan) : ""}</div>
      ${sgHtml(h)}
      <div class="acts"><button class="sm" data-act="spkopen" data-id="${esc(s.id)}">Buka kroscek (${nk})</button>
        <button class="sm" data-act="ambilnew" data-id="${esc(s.id)}">+ Pengambilan</button>
        ${h.selesai ? `<button class="sm" data-act="spknew" data-id="${esc(r.id)}">SPK baru</button>` : ""}
        <button class="btn-s sm" data-act="spkedit" data-id="${esc(s.id)}">Edit</button>
        ${h.n || nk ? `<span class="muted">Sudah ada pengambilan/kroscek, tidak bisa dihapus</span>` : `<button class="btn-d sm" data-act="spkdel" data-id="${esc(s.id)}">Hapus</button>`}</div></div>`;
    }).join("") || `<p class="muted">Belum ada data SPK.</p>`) +
    `</div>`
  );
}
function jadwalSection(r) {
  const j = jadwalK(r);
  if (!j)
    return `<div class="card"><h2>Jadwal kroscek</h2><p class="muted">Tidak ada SPK yang sedang berjalan.</p></div>`;
  const info = `<p class="muted">${jadwalTxt(j)}${j.hari.length ? ` · minggu ini ${j.minggu} dari ${j.hari.length}` : ""}</p>`;
  if (!(kjEdit && kjEdit.id === r.id))
    return `<div class="card"><h2>Jadwal kroscek</h2>${info}
    ${j.hari.length ? `<div class="chips">${j.hari.map((i) => `<span class="chip on ro">${HARI[i]}</span>`).join("")}</div>` : ""}
    <div class="btn-row"><button class="btn-s" data-act="kjedit" data-id="${esc(r.id)}">${j.hari.length ? "Edit jadwal" : "Atur hari kroscek"}</button>${j.hari.length ? `<button class="btn-d" data-act="kjdel" data-id="${esc(r.id)}">Hapus jadwal</button>` : ""}</div></div>`;
  return `<div class="card"><h2>Jadwal kroscek</h2>${info}
    <label>Pilih hari kroscek (boleh lebih dari satu)</label>
    <div class="chips" id="kjDays">${[1, 2, 3, 4, 5, 6, 0].map((i) => `<button type="button" class="chip${kjEdit.hari.includes(i) ? " on" : ""}" data-d="${i}">${HARI[i]}</button>`).join("")}</div>
    <div class="btn-row"><button class="btn-s" data-act="kjcancel">Batal</button><button id="kj_save">Simpan jadwal</button></div></div>`;
}
let FK = null,
  kjEdit = null;
function renderDetail() {
  const r = D.find((x) => x.id === detailId);
  if (!r) {
    if (!loaded) {
      $("v-detail").innerHTML = statusBox();
      return;
    }
    showView("spk");
    return;
  }
  const lepas = kLepas(r.id);
  const mySpks = sOf(r.id);
  const myTotT = mySpks.reduce((a, s) => a + (s.target || 0), 0);
  const myTotK = mySpks.reduce((a, s) => a + hitung(s).terangkut, 0);
  const myTotS = mySpks.reduce((a, s) => a + hitung(s).sisa, 0);
  const myTotSvc = mySpks.reduce((a, s) => a + hitung(s).service, 0);
  const myPct = myTotT ? Math.min(100, Math.round((myTotK / myTotT) * 100)) : 0;
  $("v-detail").innerHTML =
    `<button class="btn-s sm" data-act="back">‹ Kembali</button>
  <div class="card" style="margin-top:10px"><div class="rh"><h2 style="margin:0">${esc(r.nama)}</h2>${badge(r.status)}</div>
    <p>${hpCell(r.hp)}<br>${esc(r.alamat) || "<span class='muted'>Alamat belum diisi</span>"}</p>
    <div class="rl">${mapBtns(r)}</div>
    ${mySpks.length && myTotT > 0 ? `<div class="prog-box" style="margin-top:10px">
      <div class="prog-head"><span><b>Total seluruh SPK (${mySpks.length} SPK):</b> ${myTotK}/${myTotT} pcs (${myPct}%)</span><span class="muted">Sisa ${myTotS}${myTotSvc > 0 ? ` · ${myTotSvc} service` : ""}</span></div>
      <div class="prog-track"><div class="prog-fill${myTotS === 0 ? " done" : ""}" style="width:${myPct}%"></div></div>
    </div>` : ""}
    <div class="btn-row"><button class="btn-s" data-act="xls" data-id="${esc(r.id)}">Unduh Excel</button><button class="btn-s" data-act="pdf" data-id="${esc(r.id)}">Unduh PDF</button></div></div>
  ${jadwalSection(r)}
  ${spkSection(r)}
  ${lepas.length ? `<h2>Kroscek tanpa SPK (${lepas.length})</h2><p class="muted">Laporan lama yang dibuat sebelum kroscek dikaitkan ke SPK.</p>${lepas.map(kroscekItem).join("")}` : ""}`;
  if ($("kjDays"))
    $("kjDays").onclick = (e) => {
      const c = e.target.closest(".chip");
      if (!c) return;
      const d = +c.dataset.d,
        i = kjEdit.hari.indexOf(d);
      if (i >= 0) kjEdit.hari.splice(i, 1);
      else kjEdit.hari.push(d);
      c.classList.toggle("on", i < 0);
    };
  if ($("kj_save"))
    $("kj_save").onclick = () =>
      busy($("kj_save"), async () => {
        const hari = kjEdit.hari.slice().sort().join(",");
        try {
          const res = await api({ action: "kSet", id: r.id, hari });
          r.kHari = res.kHari;
          r.kNext = "";
          kjEdit = null;
          saveToLocalCache();
          renderAll();
          toast(res.kHari ? "Jadwal tersimpan" : "Jadwal dihapus");
        } catch (e) {
          toast("Gagal: " + e.message);
        }
      });
}

// ---------- Halaman satu SPK: kroscek, pengambilan, unduhan ----------
let spkdId = null,
  spkdTab = "all";
function renderSpkDetail() {
  const sp = S.find((x) => x.id === spkdId),
    r = sp && D.find((x) => x.id === sp.sid);
  if (!sp || !r) {
    if (!loaded) {
      $("v-spkd").innerHTML = statusBox();
      return;
    }
    showView(D.some((x) => x.id === detailId) ? "detail" : "spk");
    return;
  }
  detailId = r.id;
  const h = hitung(sp),
    no = spkNo(r, sp),
    ks = kOfSpk(sp.id)
      .slice()
      .sort((a, b) => b.waktu.localeCompare(a.waktu)),
    na = ambilOf(sp.id).length;
  const keep =
    FK && FK.spk === sp.id && $("k_cat")
      ? { cat: $("k_cat").value, tgl: $("k_tgl") ? $("k_tgl").value : todayStr(), ph: FK.items() }
      : null;
  const showK = spkdTab === "all" || spkdTab === "kroscek";
  const showP = spkdTab === "all" || spkdTab === "ambil";
  $("v-spkd").innerHTML =
    `<button class="btn-s sm" data-act="spkback">‹ Kembali ke supplier</button>
  <div class="card" style="margin-top:10px"><div class="rh"><h2 style="margin:0">SPK ke-${no} · ${esc(r.nama)}</h2>${spkBd(sp, h)}</div>
    <div class="muted">${fmtDay(sp.mulai)} - ${fmtDay(sp.selesai)}${sp.jumlah ? " · " + esc(sp.jumlah) : ""}${sp.catatan ? " · " + esc(sp.catatan) : ""}</div>
    ${sgHtml(h)}
    <div class="btn-row"><button class="btn-s" data-act="spkedit" data-id="${esc(sp.id)}">Edit SPK</button><button class="btn-s" data-act="sxls" data-id="${esc(sp.id)}">Unduh Excel</button><button class="btn-s" data-act="spdf" data-id="${esc(sp.id)}">Unduh PDF</button></div></div>
  <div class="spkd-tabs" id="spkdTabs">
    <button type="button" class="spkd-tab${spkdTab === "all" ? " on" : ""}" data-st="all">Semua</button>
    <button type="button" class="spkd-tab${spkdTab === "kroscek" ? " on" : ""}" data-st="kroscek">Kroscek (${ks.length})</button>
    <button type="button" class="spkd-tab${spkdTab === "ambil" ? " on" : ""}" data-st="ambil">Pengambilan (${na})</button>
  </div>
  <div id="spkdKSec" class="${showK ? "" : "hidden"}">
    <div class="card"><h2>Laporan kroscek baru</h2>
      <label for="k_tgl">Tanggal kroscek</label><input id="k_tgl" type="date" value="${esc(keep ? keep.tgl : todayStr())}">
      <label>Foto</label>${photoHtml("k_")}
      <label for="k_cat">Catatan cepat (1 tap)</label>
      <div class="chips k-quick-chips" id="kQuickChips">${KROSCEK_CHIPS.map((t) => `<button type="button" class="chip" data-kq="${esc(t)}">${esc(t)}</button>`).join("")}</div>
      <textarea id="k_cat" rows="3" maxlength="1500" placeholder="Tap chip di atas atau tulis progres produksi..."></textarea>
      <p class="err" id="k_err"></p><button id="k_save" style="width:100%">Simpan laporan</button></div>
    <h2>Riwayat kroscek (${ks.length})</h2>
    ${ks.map(kroscekItem).join("") || `<p class="muted">Belum ada laporan kroscek untuk SPK ini.</p>`}
  </div>
  <div id="spkdPSec" class="card ${showP ? "" : "hidden"}" style="margin-top:14px"><div class="rh"><h2 style="margin:0">Riwayat pengambilan (${na})</h2><button class="sm" data-act="ambilnew" data-id="${esc(sp.id)}">+ Pengambilan</button></div>
    ${evHtml(sp) || `<p class="muted">Belum ada catatan pengambilan.</p>`}</div>`;
  FK = initPhotos("k_", keep ? keep.ph : [], () => ({
    nama: r.nama,
    lat: r.lat,
    lng: r.lng,
  }));
  FK.sid = r.id;
  FK.spk = sp.id;
  if (keep) $("k_cat").value = keep.cat;
  if ($("spkdTabs")) {
    $("spkdTabs").onclick = (e) => {
      const b = e.target.closest("[data-st]");
      if (!b) return;
      spkdTab = b.dataset.st;
      $("spkdTabs")
        .querySelectorAll("[data-st]")
        .forEach((x) => x.classList.toggle("on", x.dataset.st === spkdTab));
      $("spkdKSec").classList.toggle("hidden", spkdTab === "ambil");
      $("spkdPSec").classList.toggle("hidden", spkdTab === "kroscek");
    };
  }
  if ($("kQuickChips")) {
    $("kQuickChips").onclick = (e) => {
      const b = e.target.closest("[data-kq]");
      if (!b) return;
      const ta = $("k_cat");
      const curVal = ta.value.trim();
      const phrase = b.dataset.kq;
      ta.value = curVal ? `${curVal}, ${phrase.toLowerCase()} ` : `${phrase} `;
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
    };
  }
  $("k_save").onclick = () =>
    busy($("k_save"), async () => {
      $("k_err").textContent = "";
      try {
        const cat = $("k_cat").value.trim();
        const tgl = $("k_tgl") ? $("k_tgl").value : todayStr();
        if (!FK.count() && !cat)
          throw new Error("Isi catatan atau tambahkan foto.");
        let foto = [],
          fotoBaru = [];
        try {
          foto = await FK.upload();
        } catch (e) {
          if (
            navigator.onLine &&
            !/fetch|network|offline|failed/i.test(e.message)
          )
            throw e;
          const it = FK.items();
          foto = it.filter((f) => f.id).map((f) => f.id);
          fotoBaru = it.filter((f) => !f.id && f.data).map((f) => f.data);
        }
        try {
          if (fotoBaru.length) throw new Error("network: foto belum terunggah");
          const res = await api({
            action: "kroscekSave",
            sid: r.id,
            spk: sp.id,
            tgl,
            catatan: cat,
            foto,
          });
          FK = null;
          K.unshift(res.rec);
          saveToLocalCache();
          renderAll();
          toast("Laporan tersimpan");
        } catch (netErr) {
          if (
            !navigator.onLine ||
            /fetch|network|offline|failed/i.test(netErr.message)
          ) {
            const tempId = "draft_k_" + Date.now().toString(36);
            const localRec = {
              id: tempId,
              sid: r.id,
              spk: sp.id,
              waktu: tgl ? tgl + "T12:00:00.000Z" : new Date().toISOString(),
              catatan: cat,
              foto,
            };
            FK = null;
            K.unshift(localRec);
            saveToLocalCache();
            addToOfflineQueue({
              kind: "kroscek",
              payload: {
                action: "kroscekSave",
                sid: r.id,
                spk: sp.id,
                tgl,
                catatan: cat,
                foto,
                fotoBaru,
              },
              tempId,
            });
            renderAll();
            toast(
              "Sinyal tidak ada: Laporan kroscek tersimpan lokal & otomatis terkirim saat online",
            );
          } else {
            throw netErr;
          }
        }
      } catch (e) {
        $("k_err").textContent = e.message;
      }
    });
}

// ---------- Peta Interaktif ----------
let map,
  layer,
  mapRouteLayer,
  mapMyMarker,
  tileNormalLayer,
  tileSatelitLayer,
  mapMode = "normal";
let mapSig = "",
  mapFitKey = null,
  mapFilter = "all",
  mapShowRoute = false,
  mapShowLabels = false,
  pendingMapFocusId = null;
const markerById = new Map();

const TILES = {
  normal: {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attr: "&copy; OpenStreetMap",
    maxZoom: 19,
  },
  satelit: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attr: "&copy; Esri",
    maxZoom: 19,
    maxNativeZoom: 18,
  },
};

const markerSize = (z) => ({
  r: z < 11 ? 3.5 : z < 13 ? 4.5 : z < 15 ? 6 : z < 17 ? 8 : 9,
  w: z < 15 ? 1.2 : 2.5,
});
function resizeMarkers() {
  if (!map || !layer) return;
  const s = markerSize(map.getZoom());
  layer.eachLayer((m) => {
    if (m.setStyle) m.setStyle({ radius: s.r, weight: s.w });
  });
}

function mapTodayList() {
  const today = todayStr();
  const fuToday = D.filter(
    (r) => r.fu && !r.fuDone && r.fu <= today && FU_ST.includes(r.status),
  );
  const kToday = D.filter((r) => r.status === "SPK")
    .map((r) => ({ r, j: jadwalK(r) }))
    .filter((x) => x.j && x.j.hari.length && x.j.hariIni && !x.j.sudah)
    .map((x) => x.r);
  const all = [
    ...fuToday,
    ...kToday.filter((kr) => !fuToday.some((fr) => fr.id === kr.id)),
  ];
  return myPos
    ? all.slice().sort((a, b) => (jarakKm(a) ?? 9999) - (jarakKm(b) ?? 9999))
    : all;
}

function mapFilteredRows() {
  const f = $("mapSt") ? $("mapSt").value : "";
  const today = todayStr();
  let rows = D.filter((r) => !f || r.status === f);
  if (mapFilter === "today") {
    const idsToday = new Set(mapTodayList().map((x) => x.id));
    rows = rows.filter((r) => idsToday.has(r.id));
  } else if (mapFilter === "spk") {
    rows = rows.filter((r) => r.status === "SPK");
  } else if (mapFilter === "svc") {
    rows = rows.filter(
      (r) => r.status === "SPK" && sOf(r.id).some((s) => hitung(s).service > 0),
    );
  } else if (mapFilter === "fu") {
    rows = rows.filter(
      (r) => r.fu && !r.fuDone && FU_ST.includes(r.status) && r.fu <= addDays(today, 30),
    );
  }
  return rows;
}

function syncMapControls() {
  if ($("mapChips")) {
    $("mapChips")
      .querySelectorAll("[data-mf]")
      .forEach((b) => b.classList.toggle("on", b.dataset.mf === mapFilter));
  }
  if ($("mapRouteBtn")) $("mapRouteBtn").classList.toggle("on", mapShowRoute);
  if ($("mapLabelBtn")) $("mapLabelBtn").classList.toggle("on", mapShowLabels);
  if ($("mapLocateBtn")) $("mapLocateBtn").classList.toggle("on", !!myPos);
}

function waHref(hp) {
  let n = String(hp || "").replace(/\D/g, "");
  if (!n) return "";
  n = n.startsWith("0") ? "62" + n.slice(1) : n.startsWith("8") ? "62" + n : n;
  return "https://wa.me/" + n;
}

function openOnMap(id) {
  const r = D.find((x) => x.id === id);
  if (!r || r.lat == null || r.lng == null)
    return toast("Lokasi klien ini belum punya koordinat.");
  mapFilter = "all";
  if ($("mapSt")) $("mapSt").value = "";
  pendingMapFocusId = id;
  mapSig = "";
  syncMapControls();
  showView("peta");
}

function switchMapTile(mode) {
  if (!map) return;
  mapMode = mode;
  if (tileNormalLayer) map.removeLayer(tileNormalLayer);
  if (tileSatelitLayer) map.removeLayer(tileSatelitLayer);
  const t = TILES[mode];
  const newTile = L.tileLayer(t.url, {
    maxZoom: t.maxZoom,
    maxNativeZoom: t.maxNativeZoom || t.maxZoom,
    attribution: t.attr,
  });
  newTile.addTo(map);
  if (mode === "normal") tileNormalLayer = newTile;
  else tileSatelitLayer = newTile;
  document
    .querySelectorAll(".tile-btn")
    .forEach((b) => b.classList.remove("on"));
  const btn = mode === "normal" ? $("tileNormal") : $("tileSatelit");
  if (btn) btn.classList.add("on");
}

function drawMyPosMarker() {
  if (!map || !myPos) return;
  if (mapMyMarker) map.removeLayer(mapMyMarker);
  mapMyMarker = L.marker([myPos.lat, myPos.lng], {
    icon: L.divIcon({
      className: "",
      html: '<div class="map-my-dot" title="Posisi Anda"></div>',
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    }),
    zIndexOffset: 900,
  })
    .bindPopup("<b>Posisi Anda sekarang</b>")
    .addTo(map);
}

function renderMap() {
  if (cur !== "peta") return;
  syncMapControls();
  if (!map) {
    map = L.map("map", { attributionControl: false }).setView([-6.6, 110.7], 8);
    L.control.attribution({ prefix: false }).addTo(map);
    tileNormalLayer = L.tileLayer(TILES.normal.url, {
      maxZoom: 19,
      maxNativeZoom: 19,
      attribution: TILES.normal.attr,
    }).addTo(map);
    layer = L.layerGroup().addTo(map);
    mapRouteLayer = L.layerGroup().addTo(map);
    map.on("zoomend", resizeMarkers);
    switchMapTile("satelit");
    const tn = $("tileNormal"),
      ts = $("tileSatelit");
    if (tn) tn.onclick = () => switchMapTile("normal");
    if (ts) ts.onclick = () => switchMapTile("satelit");
  }
  setTimeout(() => map.invalidateSize(), 60);
  drawMyPosMarker();

  const f = $("mapSt").value,
    all = mapFilteredRows(),
    pts = all.filter((r) => r.lat != null && r.lng != null);
  const posSig = myPos ? `${myPos.lat.toFixed(4)},${myPos.lng.toFixed(4)}` : "";
  const sig =
    [f, mapFilter, mapShowRoute ? 1 : 0, mapShowLabels ? 1 : 0, posSig, all.length].join("|") +
    "|" +
    pts
      .map((r) =>
        [
          r.id,
          r.lat,
          r.lng,
          r.status,
          r.nama,
          r.alamat,
          r.hp,
          r.estimasi,
          r.catatan,
          (r.foto || [])[0] || "",
        ].join("~"),
      )
      .join("^");
  if (sig !== mapSig) {
    mapSig = sig;
    layer.clearLayers();
    mapRouteLayer.clearLayers();
    markerById.clear();

    pts.forEach((r) => {
      const fotoId = r.foto && r.foto.length ? r.foto[0] : null;
      const dist = jarakKm(r);
      const distHtml =
        dist != null
          ? `<span class="map-dist">${dist < 1 ? Math.round(dist * 1000) + " m" : dist.toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " km"} dari Anda</span>`
          : "";
      const wa = waHref(r.hp);
      const hasSpkHist = r.status === "SPK" || sOf(r.id).length > 0 || kOf(r.id).length > 0;
      const popupHtml = `
        <div class="map-card-thumb">
          ${fotoId ? fimg(fotoId) : `<div style="height:100%;display:flex;align-items:center;justify-content:center;color:var(--muted);font-size:0.8rem"><svg class="ico" viewBox="0 0 24 24"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg> Belum ada foto rumah</div>`}
          <span class="badge map-card-badge" style="--c:${COL[r.status] || "#0d9488"}">${esc(r.status)}</span>
        </div>
        <div class="map-card-body">
          <b>${esc(r.nama)}</b>
          ${distHtml}
          <div class="map-card-meta">
            ${r.alamat ? `<div><svg class="ico" viewBox="0 0 24 24"><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg> ${esc(r.alamat)}</div>` : ""}
            ${r.hp ? `<div><svg class="ico" viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 0 1-2.18 2A19.86 19.86 0 0 1 3.09 4.18 2 2 0 0 1 5.07 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L9.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg> <a href="tel:${esc(r.hp)}" class="lnk">${esc(r.hp)}</a></div>` : ""}
            ${r.estimasi && r.estimasi !== "-" ? `<div><svg class="ico" viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg> Est: ${esc(r.estimasi)}</div>` : ""}
          </div>
          ${r.catatan ? `<div class="map-card-note">${esc(r.catatan)}</div>` : ""}
          <div class="map-card-acts">
            <a href="${esc(mapUrl(r))}" target="_blank" rel="noopener" class="btn-s"><svg class="ico" viewBox="0 0 24 24"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg> Rute</a>
            ${wa ? `<a href="${esc(wa)}" target="_blank" rel="noopener" class="btn-s" style="color:#16a34a">Chat WA</a>` : ""}
            <button type="button" class="btn-s sm" data-act="edit" data-id="${esc(r.id)}">Edit</button>
            ${hasSpkHist ? `<button type="button" class="sm" data-act="detail" data-id="${esc(r.id)}">Supplier</button>` : ""}
          </div>
        </div>
      `;

      const m = L.circleMarker([r.lat, r.lng], {
        radius: markerSize(map.getZoom()).r,
        color: "#ffffff",
        weight: markerSize(map.getZoom()).w,
        fillColor: COL[r.status] || "#0d9488",
        fillOpacity: 0.95,
      }).bindPopup(popupHtml, { maxWidth: 280, minWidth: 245 });
      if (mapShowLabels) {
        m.bindTooltip(esc(r.nama), {
          permanent: true,
          direction: "right",
          offset: [8, 0],
          className: "map-lbl",
        });
      }
      m.addTo(layer);
      markerById.set(r.id, m);
    });

    // Jalur kunjungan hari ini (polyline + nomor urut)
    if (mapShowRoute) {
      const routePts = mapTodayList().filter((r) => r.lat != null && r.lng != null);
      if (routePts.length) {
        const latlngs = [
          ...(myPos ? [[myPos.lat, myPos.lng]] : []),
          ...routePts.map((r) => [r.lat, r.lng]),
        ];
        if (latlngs.length >= 2) {
          L.polyline(latlngs, {
            color: "#4f46e5",
            weight: 3.5,
            opacity: 0.9,
            dashArray: "8 6",
          }).addTo(mapRouteLayer);
        }
        routePts.forEach((r, idx) => {
          L.marker([r.lat, r.lng], {
            icon: L.divIcon({
              className: "",
              html: `<div class="map-route-num">${idx + 1}</div>`,
              iconSize: [22, 22],
              iconAnchor: [11, 26],
            }),
            interactive: false,
            zIndexOffset: 600,
          }).addTo(mapRouteLayer);
        });
      }
    }

    const fitKey = `${f}|${mapFilter}|${mapShowRoute ? 1 : 0}`;
    if (pts.length && mapFitKey !== fitKey && !pendingMapFocusId) {
      mapFitKey = fitKey;
      map.fitBounds(
        pts.map((r) => [r.lat, r.lng]),
        { padding: [40, 40], maxZoom: 16 },
      );
    }
  }

  if (pendingMapFocusId) {
    const targetId = pendingMapFocusId;
    pendingMapFocusId = null;
    const m = markerById.get(targetId);
    if (m) {
      setTimeout(() => {
        map.setView(m.getLatLng(), 17, { animate: true });
        m.openPopup();
      }, 120);
    }
  }

  $("mapInfo").textContent =
    `${pts.length} lokasi tampil.` +
    (all.length > pts.length
      ? ` ${all.length - pts.length} data belum punya koordinat.`
      : "") +
    (mapShowRoute ? " Jalur kunjungan hari ini aktif." : "");
}

// Wire interactive map controls
if ($("mapChips")) {
  $("mapChips").onclick = (e) => {
    const b = e.target.closest("[data-mf]");
    if (!b) return;
    mapFilter = b.dataset.mf;
    mapFitKey = null;
    syncMapControls();
    renderMap();
  };
}
if ($("mapLocateBtn")) {
  $("mapLocateBtn").onclick = () =>
    busy($("mapLocateBtn"), async () => {
      try {
        await posisiSaya();
        mapSig = "";
        renderMap();
        if (map && myPos) map.setView([myPos.lat, myPos.lng], 15, { animate: true });
        toast("Posisi Anda ditemukan. Jarak tampil di popup klien.");
      } catch (err) {
        toast(err.message);
      }
    });
}
if ($("mapRouteBtn")) {
  $("mapRouteBtn").onclick = () => {
    const routePts = mapTodayList().filter((r) => r.lat != null && r.lng != null);
    if (!mapShowRoute && !routePts.length)
      return toast("Tidak ada kunjungan hari ini yang memiliki koordinat.");
    mapShowRoute = !mapShowRoute;
    mapFitKey = null;
    syncMapControls();
    renderMap();
  };
}
if ($("mapLabelBtn")) {
  $("mapLabelBtn").onclick = () => {
    mapShowLabels = !mapShowLabels;
    syncMapControls();
    renderMap();
  };
}
if ($("mapQ") && $("mapSuggest")) {
  const drawMapSuggest = () => {
    const q = $("mapQ").value.trim().toLowerCase();
    const box = $("mapSuggest");
    if (!q) {
      box.classList.add("hidden");
      box.innerHTML = "";
      return;
    }
    const matches = D.filter((r) =>
      [r.nama, r.alamat, r.status].join(" ").toLowerCase().includes(q),
    ).slice(0, 8);
    if (!matches.length) {
      box.innerHTML = `<div class="map-suggest-item" style="cursor:default"><span>Tidak ditemukan</span></div>`;
      box.classList.remove("hidden");
      return;
    }
    box.innerHTML = matches
      .map(
        (r) =>
          `<button type="button" class="map-suggest-item" data-mapid="${esc(r.id)}"><span><b>${esc(r.nama)}</b><small>${esc(r.alamat || "Tanpa alamat")}${r.lat == null ? " · belum ada lokasi" : ""}</small></span>${badge(r.status)}</button>`,
      )
      .join("");
    box.classList.remove("hidden");
  };
  $("mapQ").oninput = drawMapSuggest;
  $("mapQ").onfocus = drawMapSuggest;
  $("mapSuggest").onclick = (e) => {
    const b = e.target.closest("[data-mapid]");
    if (!b) return;
    $("mapSuggest").classList.add("hidden");
    const r = D.find((x) => x.id === b.dataset.mapid);
    if (r) $("mapQ").value = r.nama;
    openOnMap(b.dataset.mapid);
  };
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".map-search-wrap") && $("mapSuggest"))
      $("mapSuggest").classList.add("hidden");
  });
}

// ---------- Navigasi & Peringatan Form Belum Disimpan ----------
function hasUnsavedDraft(viewName) {
  if (viewName === "input" && FI && FI.isDirty && FI.isDirty()) return true;
  if (
    viewName === "spkd" &&
    (($("k_cat") && $("k_cat").value.trim().length > 0) || (FK && FK.count() > 0))
  )
    return true;
  return false;
}
window.addEventListener("beforeunload", (e) => {
  if (hasUnsavedDraft(cur)) {
    e.preventDefault();
    e.returnValue = "";
  }
});

function showView(v, force = false) {
  if (!force && v !== cur && hasUnsavedDraft(cur)) {
    if (!confirm("Form masih berisi data/foto yang belum disimpan. Yakin ingin pindah halaman?"))
      return;
    if (cur === "spkd") FK = null;
  }
  cur = v;
  try {
    sessionStorage.setItem("view", v);
    if (v === "detail" || v === "spkd")
      sessionStorage.setItem("did", detailId || "");
    if (v === "spkd") sessionStorage.setItem("sdid", spkdId || "");
  } catch (e) {}
  document
    .querySelectorAll(".view")
    .forEach((s) => s.classList.toggle("hidden", s.id !== "v-" + v));
  document
    .querySelectorAll(".nav[data-v]")
    .forEach((b) =>
      b.classList.toggle(
        "on",
        b.dataset.v === (v === "detail" || v === "spkd" ? "spk" : v),
      ),
    );
  scrollTo(0, 0);
  if (document.activeElement && document.activeElement.blur)
    document.activeElement.blur(); // cegah keyboard HP muncul sendiri
  if (v === "dash") aman(renderDash);
  if (v === "riwayat") aman(renderRiwayat);
  if (v === "spk") aman(renderSpk);
  if (v === "detail") aman(renderDetail);
  if (v === "spkd") aman(renderSpkDetail);
  if (v === "peta") renderMap();
  if (v === "ai") aman(renderAi);
}
document.querySelectorAll(".nav[data-v]").forEach(
  (b) =>
    (b.onclick = () => {
      if (b.dataset.v === "riwayat" && cur !== "riwayat") {
        $("stF").value = "";
        $("q").value = "";
        missFilter = "";
        page = 1;
        renderRiwayat();
      }
      showView(b.dataset.v);
    }),
);

// Satu bagian error tidak boleh mematikan bagian lain
const aman = (fn) => {
  try {
    fn();
  } catch (e) {
    console.error(fn.name + ":", e);
  }
};
function renderAll() {
  if (!loaded && loading) {
    $("stats").innerHTML = skeletonStats();
    $("list").innerHTML = skeletonCards(4);
    $("spkList").innerHTML = skeletonCards(3);
    document
      .querySelectorAll("#v-dash .dash-grid")
      .forEach((x) => x.classList.add("hidden"));
    return;
  }
  aman(renderDash);
  aman(renderRiwayat);
  aman(renderSpk);
  if (!loaded) $("stats").innerHTML = statusBox();
  document
    .querySelectorAll("#v-dash .dash-grid")
    .forEach((x) => x.classList.toggle("hidden", !loaded));
  if (cur === "detail" && !document.querySelector("dialog[open]"))
    aman(renderDetail);
  if (cur === "spkd" && !document.querySelector("dialog[open]"))
    aman(renderSpkDetail);
  aman(renderMap);
}
$("stF").innerHTML =
  `<option value="">Semua</option>` +
  STATUS.map((s) => `<option>${s}</option>`).join("");
$("mapSt").innerHTML =
  `<option value="">Semua status</option>` +
  STATUS.map((s) => `<option>${s}</option>`).join("");
$("legend").innerHTML = STATUS.map(
  (s) => `<span style="--c:${COL[s]}"><i></i>${s}</span>`,
).join("");
$("mapSt").onchange = renderMap;
$("period").onchange = renderDash;
$("q").oninput = () => {
  page = 1;
  renderRiwayat();
};
$("stF").onchange = () => {
  page = 1;
  renderRiwayat();
};
$("pp").onchange = () => {
  page = 1;
  renderRiwayat();
};
if ($("tglMulai"))
  $("tglMulai").onchange = () => {
    page = 1;
    renderRiwayat();
  };
if ($("tglSelesai"))
  $("tglSelesai").onchange = () => {
    page = 1;
    renderRiwayat();
  };
if ($("resetFilterBtn"))
  $("resetFilterBtn").onclick = () => {
    $("q").value = "";
    $("stF").value = "";
    missFilter = "";
    if ($("tglMulai")) $("tglMulai").value = "";
    if ($("tglSelesai")) $("tglSelesai").value = "";
    page = 1;
    renderRiwayat();
  };
if ($("riwayatStChips")) {
  $("riwayatStChips").onclick = (e) => {
    const b = e.target.closest("[data-rst]");
    if (!b) return;
    $("stF").value = b.dataset.rst;
    page = 1;
    renderRiwayat();
  };
}
if ($("riwayatMissChips")) {
  $("riwayatMissChips").onclick = (e) => {
    const b = e.target.closest("[data-miss]");
    if (!b) return;
    missFilter = b.dataset.miss;
    page = 1;
    renderRiwayat();
  };
}

// SPK Search & Sort
if ($("spkQ")) $("spkQ").oninput = renderSpk;
if ($("spkSort")) $("spkSort").onchange = renderSpk;

// ===== DARK MODE TOGGLE =====
(function initDarkMode() {
  const DARK_KEY = "keliling_dark_mode";
  const root = document.documentElement;
  let isDark = localStorage.getItem(DARK_KEY);
  if (isDark === null)
    isDark = window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "1"
      : "0";
  function applyDark(val) {
    if (val === "1") {
      root.setAttribute("data-theme", "dark");
      const icon = $("darkIcon");
      if (icon)
        icon.innerHTML =
          "<circle cx='12' cy='12' r='5'/><path d='M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42'/>";
      const lbl = $("darkLabel");
      if (lbl) lbl.textContent = "Light";
    } else {
      root.setAttribute("data-theme", "light");
      const icon = $("darkIcon");
      if (icon)
        icon.innerHTML =
          "<path d='M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z'/>";
      const lbl = $("darkLabel");
      if (lbl) lbl.textContent = "Dark";
    }
  }
  applyDark(isDark);
  const btn = $("darkBtn");
  if (btn)
    btn.onclick = () => {
      isDark = isDark === "1" ? "0" : "1";
      localStorage.setItem(DARK_KEY, isDark);
      applyDark(isDark);
    };
})();

// ===== SYNC TIMESTAMP =====
let lastSyncTime = null;
function updateSyncBadgeTime() {
  const badge = $("syncBadge");
  if (!badge || !lastSyncTime) return;
  const mins = Math.floor((Date.now() - lastSyncTime) / 60000);
  if (
    badge.classList.contains("syncing") ||
    badge.classList.contains("pending")
  )
    return;
  if (mins < 1) badge.textContent = "Tersinkron barusan";
  else if (mins < 60) badge.textContent = "Sinkron " + mins + " mnt lalu";
  else badge.textContent = "Sinkron " + Math.floor(mins / 60) + " jam lalu";
}
setInterval(updateSyncBadgeTime, 60000);

// ===== PULL TO REFRESH =====
(function initPullToRefresh() {
  let startY = 0,
    pulling = false,
    indicator = null;
  function createIndicator() {
    if (indicator) return;
    indicator = document.createElement("div");
    indicator.id = "pullIndicator";
    indicator.innerHTML =
      '<svg viewBox="0 0 24 24" style="width:20px;height:20px;stroke:var(--brand);fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg><span>Tarik untuk segarkan</span>';
    indicator.style.cssText =
      "position:fixed;top:0;left:50%;transform:translateX(-50%) translateY(-70px);transition:transform 0.2s;z-index:999;background:var(--surface);border:1px solid var(--border);border-radius:0 0 20px 20px;padding:12px 22px;display:flex;align-items:center;gap:10px;font-size:0.85rem;font-weight:600;color:var(--muted);box-shadow:var(--shadow-lg);";
    document.body.appendChild(indicator);
  }
  document.addEventListener(
    "touchstart",
    (e) => {
      if (window.scrollY > 10) return;
      if (
        cur === "peta" ||
        cur === "ai" ||
        document.querySelector("dialog[open]") ||
        $("lb").classList.contains("on")
      )
        return;
      if (
        e.target.closest &&
        e.target.closest(
          "#map, .leaflet-container, input, textarea, select, dialog",
        )
      )
        return;
      startY = e.touches[0].clientY;
      pulling = true;
    },
    { passive: true },
  );
  document.addEventListener(
    "touchmove",
    (e) => {
      if (!pulling) return;
      const dy = e.touches[0].clientY - startY;
      if (dy > 20) {
        createIndicator();
        const pct = Math.min(dy / 80, 1);
        indicator.style.transform =
          "translateX(-50%) translateY(" + ((pct - 1) * 70 + 70) + "px)";
        indicator.querySelector("span").textContent =
          dy > 70 ? "Lepaskan untuk segarkan" : "Tarik untuk segarkan";
        indicator.querySelector("svg").style.transform =
          "rotate(" + pct * 180 + "deg)";
      }
    },
    { passive: true },
  );
  document.addEventListener("touchend", (e) => {
    if (!pulling || !indicator) {
      pulling = false;
      return;
    }
    const dy = e.changedTouches[0].clientY - startY;
    if (dy > 70) {
      indicator.querySelector("span").textContent = "Menyegarkan...";
      muat(false);
    }
    indicator.style.transform = "translateX(-50%) translateY(-70px)";
    setTimeout(() => {
      if (indicator) {
        indicator.remove();
        indicator = null;
      }
    }, 350);
    pulling = false;
  });
})();
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act]");
  if (!b || b.disabled) return;
  const a = b.dataset.act,
    id = b.dataset.id,
    r = D.find((x) => x.id === id);
  if (
    r &&
    String(r.id).startsWith("draft_") &&
    ["edit", "promote", "fudone", "fuundo", "del", "detail"].includes(a)
  )
    return toast(
      "Data ini masih menunggu sinyal untuk terkirim. Coba lagi setelah tersinkron.",
    );
  if (a === "pg") {
    page = +b.dataset.p;
    renderRiwayat();
    scrollTo(0, 0);
  } else if (a === "reload") muat();
  else if (a === "fumore") {
    fuExpand = !fuExpand;
    renderDash();
  } else if (a === "urut")
    busy(b, async () => {
      const w = b.dataset.w;
      if (urut[w] === "jarak") {
        urut[w] = "tgl";
        renderDash();
        return;
      }
      try {
        await posisiSaya();
        urut[w] = "jarak";
        renderDash();
      } catch (err) {
        toast(err.message);
      }
    });
  else if (a === "edit" && r) openEdit(r);
  else if (a === "promote" && r) promote(r);
  else if (a === "fudone" && r) setFuDone(r, true);
  else if (a === "fuundo" && r) setFuDone(r, false);
  else if (a === "detail" && r) {
    detailId = id;
    showView("detail");
  } else if (a === "back") {
    kjEdit = null;
    showView("spk");
  } else if (a === "kjedit" && r) {
    kjEdit = { id, hari: (jadwalK(r) || { hari: [] }).hari.slice() };
    renderDetail();
  } else if (a === "kjcancel") {
    kjEdit = null;
    renderDetail();
  } else if (a === "kjdel" && r)
    busy(b, async () => {
      if (
        !confirm(
          "Hapus jadwal kroscek " +
            r.nama +
            "?\n\nLaporan kroscek yang sudah ada tidak ikut terhapus.",
        )
      )
        return;
      try {
        const res = await api({ action: "kSet", id, hari: "" });
        r.kHari = res.kHari;
        r.kNext = "";
        kjEdit = null;
        saveToLocalCache();
        renderAll();
        toast("Jadwal dihapus");
      } catch (err) {
        toast("Gagal: " + err.message);
      }
    });
  else if (a === "spknew") openSpk(id, null, false);
  else if (a === "spkedit") {
    const s = S.find((x) => x.id === id);
    if (s) openSpk(s.sid, s, false);
  } else if (a === "spkdel") {
    if (ambilOf(id).length)
      return toast(
        "SPK ini sudah punya catatan pengambilan, tidak bisa dihapus. Silakan edit saja.",
      );
    if (!confirm("Hapus SPK ini? (Hanya untuk SPK kosong yang salah input.)"))
      return;
    const i = S.findIndex((x) => x.id === id),
      s = S[i];
    S.splice(i, 1);
    renderAll();
    try {
      await api({ action: "spkDelete", id });
      saveToLocalCache();
      toast("SPK dihapus");
    } catch (err) {
      S.splice(i, 0, s);
      renderAll();
      toast("Gagal menghapus: " + err.message);
    }
  } else if (a === "ambilnew") openAmbil(id);
  else if (a === "ambiledit") openAmbilEdit(id);
  else if (a === "ambildel") {
    const x = A.find((z) => z.id === id),
      sp = x && S.find((s) => s.id === x.spk);
    if (!x || !sp) return;
    const A0 = A;
    A = A.filter((z) => z.id !== id);
    const ok = hitung(sp).service >= 0;
    A = A0;
    if (!ok)
      return toast(
        "Tidak bisa dihapus: barang di service jadi minus. Hapus cek ulang terkait dulu.",
      );
    if (!confirm("Hapus catatan pengambilan ini?")) return;
    const i = A.indexOf(x);
    A.splice(i, 1);
    renderAll();
    try {
      await api({ action: "ambilDelete", id });
      saveToLocalCache();
      toast("Catatan dihapus");
    } catch (err) {
      A.splice(i, 0, x);
      renderAll();
      toast("Gagal menghapus: " + err.message);
    }
  } else if (a === "del" && r) {
    const ns = sOf(id).length,
      na = A.filter((z) => z.sid === id).length,
      nk = K.filter((k) => k.sid === id).length;
    if (
      !confirm(
        `Hapus "${r.nama}"?\n\nYang ikut hilang permanen:\n- ${ns} SPK\n- ${na} catatan pengambilan\n- ${nk} laporan kroscek`,
      )
    )
      return;
    const i = D.indexOf(r),
      ks = K.filter((k) => k.sid === id),
      ss = S.filter((s) => s.sid === id),
      as = A.filter((z) => z.sid === id);
    D.splice(i, 1);
    K = K.filter((k) => k.sid !== id);
    S = S.filter((s) => s.sid !== id);
    A = A.filter((z) => z.sid !== id);
    renderAll();
    try {
      await api({ action: "delete", id });
      saveToLocalCache();
      toast("Data dihapus");
    } catch (err) {
      D.splice(i, 0, r);
      K.push(...ks);
      S.push(...ss);
      A.push(...as);
      renderAll();
      toast("Gagal menghapus: " + err.message);
    }
  } else if (a === "editk") {
    const k = K.find((x) => x.id === id);
    if (k) openKroscekEdit(k);
  } else if (a === "delk") {
    if (!confirm("Hapus laporan kroscek ini?")) return;
    const k = K.find((x) => x.id === id),
      i = K.indexOf(k);
    K.splice(i, 1);
    renderAll();
    try {
      await api({ action: "kroscekDelete", id });
      saveToLocalCache();
      toast("Laporan dihapus");
    } catch (err) {
      K.splice(i, 0, k);
      renderAll();
      toast("Gagal menghapus: " + err.message);
    }
  } else if (a === "shareloc" && r)
    busy(b, () =>
      bagikan(
        `${r.nama}${r.alamat ? "\n" + r.alamat : ""}\n${mapUrl(r)}`,
        r.foto,
      ),
    );
  else if (a === "sharek") {
    const k = K.find((x) => x.id === id),
      s = k && D.find((x) => x.id === k.sid);
    if (!k || !s) return;
    const dObj = new Date(k.waktu);
    const tglOnly = isNaN(dObj)
      ? String(k.waktu || "")
      : dObj.toLocaleDateString("id-ID", { dateStyle: "medium" });
    busy(b, () =>
      bagikan(
        `Laporan kroscek ${s.nama}\n${tglOnly}${k.catatan ? "\n" + k.catatan : ""}${mapUrl(s) ? "\n" + mapUrl(s) : ""}`,
        k.foto,
      ),
    );
  }   else if (a === "dlfoto")
    simpanFoto(id).catch((err) => toast("Gagal: " + err.message));
  else if (a === "kfoto")
    busy(b, async () => {
      const k = K.find((x) => x.id === id),
        all = k ? k.foto : [];
      if (!all.length) return toast("Belum ada foto.");
      try {
        await simpanSemua(all);
      } catch (err) {
        toast("Gagal: " + err.message);
      }
    });
  else if (a === "xls" && r) exportSupplierXls(r);
  else if (a === "spkopen") {
    const s = S.find((x) => x.id === id);
    if (s) {
      detailId = s.sid;
      spkdId = id;
      spkdTab = "all";
      showView("spkd");
    }
  } else if (a === "spkback") {
    showView("detail");
  } else if (a === "sxls") {
    const s = S.find((x) => x.id === id),
      rr = s && D.find((x) => x.id === s.sid);
    if (rr) exportSupplierXls(rr, s);
  } else if (a === "spdf")
    busy(b, () => {
      const s = S.find((x) => x.id === id),
        rr = s && D.find((x) => x.id === s.sid);
      return rr
        ? exportSupplierPdf(rr, s).catch((err) =>
            toast("Gagal membuat PDF: " + err.message),
          )
        : null;
    });
  else if (a === "pdf" && r)
    busy(b, () =>
      exportSupplierPdf(r).catch((err) =>
        toast("Gagal membuat PDF: " + err.message),
      ),
    );
});

// ---------- Ekspor ----------
const cl = (v) => String(v ?? "").replace(/[^\u0000-\u00FF]/g, "");
const lt = (iso) => new Date(iso).toLocaleString("id-ID");
function exportRows() {
  return filtered().map((r) => ({
    Waktu: lt(r.waktu),
    Nama: r.nama,
    Alamat: r.alamat,
    "No HP": r.hp,
    Status: r.status,
    "Est. Barang/Mgg": r.estimasi,
    "Follow-up": r.fu,
    "Sudah dikunjungi": r.fuDone || "",
    Lokasi: mapUrl(r),
    Catatan: r.catatan,
  }));
}
$("xlsBtn").onclick = () => {
  const rows = exportRows();
  if (!rows.length) return toast("Tidak ada data untuk diunduh");
  const tm = $("tglMulai") ? $("tglMulai").value : "";
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Rekap");
  XLSX.writeFile(wb, `Rekap_Keliling${tm ? "_" + tm : ""}.xlsx`);
};
$("pdfBtn").onclick = () => {
  const rows = exportRows();
  if (!rows.length) return toast("Tidak ada data untuk diunduh");
  const tm = $("tglMulai") ? $("tglMulai").value : "",
    ts = $("tglSelesai") ? $("tglSelesai").value : "";
  const periStr =
    tm || ts
      ? ` · Periode: ${tm ? fmtDay(tm) : "Awal"} s/d ${ts ? fmtDay(ts) : "Sekarang"}`
      : "";
  const doc = new window.jspdf.jsPDF({
      orientation: "landscape",
      format: "a4",
    }),
    keys = Object.keys(rows[0]).filter((k) => k !== "Lokasi");
  doc.setFontSize(13);
  doc.text("Rekap Keliling Lapangan", 14, 14);
  doc.setFontSize(9);
  doc.text(
    `Dicetak ${new Date().toLocaleString("id-ID")}${periStr} · ${rows.length} data`,
    14,
    19,
  );
  doc.autoTable({
    startY: 23,
    margin: { left: 14, right: 14 },
    head: [keys],
    body: rows.map((r) => keys.map((k) => cl(r[k]))),
    styles: { fontSize: 8, cellPadding: 2, textColor: 0 },
    headStyles: { fillColor: [15, 92, 102], textColor: 255 },
  });
  doc.save(`Rekap_Keliling${tm ? "_" + tm : ""}.pdf`);
};

// only = satu SPK saja (unduhan per SPK); kosong = semua SPK supplier
const spkList = (r, only) => (only ? [only] : sOf(r.id));
const fnSuffix = (r, only) => (only ? "_SPK" + spkNo(r, only) : "");
const spkRowsOut = (r, list) =>
  list.map((s) => {
    const h = hitung(s);
    return {
      "SPK ke": spkNo(r, s),
      Mulai: s.mulai,
      Selesai: s.selesai,
      Target: h.target || "",
      Terangkut: h.terangkut,
      "Di service": h.service,
      Ditolak: h.ditolak,
      "Sisa target": h.target ? h.sisa : "",
      Status: statusSpk(h),
    };
  });
// Kroscek dikelompokkan per SPK; laporan lama masuk "Tanpa SPK"
function kGroups(r, only) {
  const g = [],
    byTime = (a, b) => a.waktu.localeCompare(b.waktu);
  spkList(r, only).forEach((s) => {
    const items = kOfSpk(s.id).slice().sort(byTime),
      n = spkNo(r, s);
    if (items.length || only)
      g.push({
        no: n,
        label: `SPK ke-${n} (${fmtDay(s.mulai)} - ${fmtDay(s.selesai)})`,
        items,
      });
  });
  if (!only) {
    const l = kLepas(r.id).slice().sort(byTime);
    if (l.length) g.push({ no: "Tanpa SPK", label: "Tanpa SPK", items: l });
  }
  return g;
}
function exportSupplierXls(r, only) {
  const wb = XLSX.utils.book_new(),
    sp = spkList(r, only);
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ["Nama", r.nama],
      ["No HP", r.hp],
      ["Alamat", r.alamat],
      ["Lokasi", mapUrl(r)],
      ["Supplier sejak", sOf(r.id)[0] ? sOf(r.id)[0].mulai : ""],
      ["Estimasi/minggu", r.estimasi],
      ["Catatan awal", r.catatan],
    ]),
    "Supplier",
  );
  if (sp.length) {
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(spkRowsOut(r, sp)),
      "SPK",
    );
    const peng = [];
    sp.forEach((s) =>
      ambilOf(s.id)
        .slice()
        .sort((a, b) => a.tgl.localeCompare(b.tgl))
        .forEach((a) =>
          peng.push({
            "SPK ke": spkNo(r, s),
            Tanggal: a.tgl,
            Jenis: a.jenis,
            Siap: a.jenis === "Cek awal" ? a.siap : "",
            Diambil: a.diambil,
            Ditolak: a.ditolak,
            Catatan: a.catatan,
          }),
        ),
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        peng.length
          ? peng
          : [{ "SPK ke": "", Tanggal: "Belum ada pengambilan" }],
      ),
      "Pengambilan",
    );
  }
  const kr = [];
  kGroups(r, only).forEach((g) =>
    g.items.forEach((k) =>
      kr.push({
        "SPK ke": g.no,
        Waktu: lt(k.waktu),
        Catatan: k.catatan,
        "Jumlah Foto": k.foto.length,
        "Link Foto": k.foto
          .map((f) => `https://drive.google.com/file/d/${f}/view`)
          .join("\n"),
      }),
    ),
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      kr.length ? kr : [{ "SPK ke": "", Waktu: "Belum ada laporan kroscek" }],
    ),
    "Kroscek",
  );
  XLSX.writeFile(
    wb,
    `Kroscek_${cl(r.nama).replace(/\W+/g, "_")}${fnSuffix(r, only)}.xlsx`,
  );
}
async function exportSupplierPdf(r, only) {
  const doc = new window.jspdf.jsPDF(),
    W = 210,
    M = 14;
  let y = 16;
  const tbl = (head, body) => {
    doc.autoTable({
      startY: y,
      margin: { left: M, right: M },
      head: [head],
      body,
      styles: { fontSize: 8, cellPadding: 2, textColor: 0 },
      headStyles: { fillColor: [15, 92, 102], textColor: 255 },
    });
    y = doc.lastAutoTable.finalY + 6;
  };
  const judul = (t) => {
    if (y > 255) {
      doc.addPage();
      y = 16;
    }
    doc.setFontSize(10);
    doc.setFont(undefined, "bold");
    doc.text(cl(t), M, y);
    doc.setFont(undefined, "normal");
    y += 3;
  };
  doc.setFontSize(14);
  doc.text(
    only
      ? `Laporan Kroscek SPK ke-${spkNo(r, only)}`
      : "Laporan Kroscek Supplier",
    M,
    y,
  );
  y += 8;
  doc.setFontSize(10);
  [
    ["Nama", r.nama],
    ["No HP", r.hp],
    ["Alamat", r.alamat],
    ["Supplier sejak", sOf(r.id)[0] ? fmtDay(sOf(r.id)[0].mulai) : "-"],
  ].forEach(([k, v]) => {
    const t = doc.splitTextToSize(`${k}: ${cl(v)}`, W - 2 * M);
    doc.text(t, M, y);
    y += t.length * 5;
  });
  if (mapUrl(r)) {
    doc.text("Lokasi: ", M, y);
    const lx = M + doc.getTextWidth("Lokasi: ");
    doc.setTextColor(10, 100, 200);
    doc.textWithLink("Buka di Google Maps", lx, y, { url: mapUrl(r) });
    doc.setTextColor(0, 0, 0);
    y += 5;
  }
  const sp = spkList(r, only);
  if (sp.length) {
    y += 4;
    judul(only ? "Ringkasan SPK" : "Ringkasan SPK");
    tbl(
      [
        "SPK",
        "Periode",
        "Target",
        "Terangkut",
        "Service",
        "Ditolak",
        "Sisa",
        "Status",
      ],
      sp.map((s) => {
        const h = hitung(s);
        return [
          `ke-${spkNo(r, s)}`,
          cl(`${fmtDay(s.mulai)} - ${fmtDay(s.selesai)}`),
          h.target || "-",
          h.terangkut,
          h.service,
          h.ditolak,
          h.target ? h.sisa : "-",
          statusSpk(h),
        ];
      }),
    );
    const rows = [];
    sp.forEach((s) =>
      ambilOf(s.id)
        .slice()
        .sort((a, b) => a.tgl.localeCompare(b.tgl))
        .forEach((a) =>
          rows.push([
            `ke-${spkNo(r, s)}`,
            cl(fmtDay(a.tgl)),
            a.jenis,
            a.jenis === "Cek awal" ? a.siap : "-",
            a.diambil,
            a.ditolak || (a.jenis === "Cek ulang" ? 0 : "-"),
            cl(a.catatan),
          ]),
        ),
    );
    if (rows.length) {
      judul("Pengambilan barang");
      tbl(
        ["SPK", "Tanggal", "Jenis", "Siap", "Diambil", "Ditolak", "Catatan"],
        rows,
      );
    }
  }
  for (const g of kGroups(r, only)) {
    y += 2;
    judul(g.no === "Tanpa SPK" ? "Kroscek tanpa SPK" : "Kroscek " + g.label);
    if (!g.items.length) {
      y += 4;
      doc.text("Belum ada laporan kroscek.", M, y);
      y += 6;
    }
    for (const k of g.items) {
      y += 2;
      if (y > 265) {
        doc.addPage();
        y = 16;
      }
      doc.setFont(undefined, "bold");
      doc.text(lt(k.waktu), M, y);
      doc.setFont(undefined, "normal");
      y += 5;
      const t = doc.splitTextToSize(cl(k.catatan) || "-", W - 2 * M);
      doc.text(t, M, y);
      y += t.length * 5 + 2;
      let col = 0,
        rh = 0;
      for (const id of k.foto) {
        try {
          const data = await besar(id),
            p = doc.getImageProperties(data),
            s = Math.min(85 / p.width, 85 / p.height),
            w = p.width * s,
            h = p.height * s,
            fmt = /^data:image\/png/i.test(data) ? "PNG" : "JPEG";
          if (col === 0 && y + 85 > 285) {
            doc.addPage();
            y = 16;
          }
          doc.addImage(data, fmt, M + col * 92, y, w, h);
          rh = Math.max(rh, h);
          if (col === 1) {
            y += rh + 4;
            rh = 0;
            col = 0;
          } else col = 1;
        } catch (imgErr) {
          if (col === 1) {
            y += rh + 4;
            rh = 0;
            col = 0;
          }
          if (y > 275) {
            doc.addPage();
            y = 16;
          }
          doc.setFontSize(8);
          doc.setTextColor(150, 150, 150);
          doc.text("[Foto tidak dapat dimuat]", M, y);
          doc.setTextColor(0, 0, 0);
          doc.setFontSize(10);
          y += 5;
        }
      }
      if (col === 1) y += rh + 4;
    }
  }
  doc.save(
    `Kroscek_${cl(r.nama).replace(/\W+/g, "_")}${fnSuffix(r, only)}.pdf`,
  );
}

// ---------- Modal SPK ----------
let spkCtx = null;
function openSpk(sid, rec, promote) {
  spkCtx = { sid, id: rec?.id, promote };
  $("spkTitle").textContent = rec ? "Edit SPK" : "SPK baru";
  $("sp_m").value = rec?.mulai || todayStr();
  $("sp_s").value = rec?.selesai || "";
  $("sp_t").value = rec?.target || "";
  $("sp_j").value = rec?.jumlah || "";
  $("sp_c").value = rec?.catatan || "";
  $("sp_err").textContent = "";
  $("spkModal").showModal();
}
$("spCancel").onclick = () => $("spkModal").close();
$("spSave").onclick = () =>
  busy($("spSave"), async () => {
    const m = $("sp_m").value,
      s = $("sp_s").value,
      t = $("sp_t").value.trim();
    if (!m || !s)
      return ($("sp_err").textContent =
        "Tanggal mulai dan selesai wajib diisi.");
    if (s < m)
      return ($("sp_err").textContent =
        "Tanggal selesai tidak boleh sebelum mulai.");
    if (!spkCtx.id && !t)
      return ($("sp_err").textContent = "Target jumlah wajib diisi.");
    if (t && !(Number.isInteger(Number(t)) && Number(t) > 0))
      return ($("sp_err").textContent =
        "Target harus angka bulat lebih dari 0.");
    const c = spkCtx,
      r = D.find((x) => x.id === c.sid);
    let old = null,
      promoted = false;
    try {
      if (c.promote) {
        old = { ...r };
        r.status = "SPK";
        try {
          await api({ action: "update", ...payload(r) });
          promoted = true;
        } catch (e) {
          Object.assign(r, old);
          throw e;
        }
      }
      const res = await api({
        action: "spkSave",
        id: c.id,
        sid: c.sid,
        mulai: m,
        selesai: s,
        target: t,
        jumlah: $("sp_j").value,
        catatan: $("sp_c").value,
      });
      promoted = false; // SPK sudah tersimpan, tidak perlu rollback
      const i = S.findIndex((x) => x.id === res.rec.id);
      if (i >= 0) S[i] = res.rec;
      else S.push(res.rec);
      saveToLocalCache();
      $("spkModal").close();
      renderAll();
      toast("SPK tersimpan");
    } catch (e) {
      let msg = e.message;
      if (promoted && old) {
        Object.assign(r, old);
        try {
          await api({ action: "update", ...payload(old) });
        } catch (_) {
          msg +=
            " Status supplier di server mungkin sudah SPK, mohon cek ulang.";
        }
        renderAll();
      }
      $("sp_err").textContent = msg;
    }
  });

// ---------- Modal pengambilan (3 mode + edit) ----------
let ambCtx = null;
function abPreview() {
  if (!ambCtx) return;
  const h = hitung(ambCtx.sp);
  const mode = ambCtx.edit ? ambCtx.edit.jenis : $("ab_j").value;
  const n = (id) => {
    const v = $(id).value.trim();
    if (v === "") return 0;
    const x = Number(v);
    return Number.isInteger(x) && x >= 0 ? x : NaN;
  };
  if (mode === "Cek ulang" || mode === "Gabungan") {
    const avail = ambCtx.edit
      ? h.service + ambCtx.edit.diambil + ambCtx.edit.ditolak
      : h.service;
    const ud = n("ab_ud"),
      ux = n("ab_ux");
    $("ab_uInfo").textContent = `Barang di service tersedia: ${avail} pcs`;
    if (isNaN(ud) || isNaN(ux)) {
      $("ab_uPrev").textContent = "";
    } else if (ud + ux > avail) {
      $("ab_uPrev").textContent = `Melebihi sisa service (${avail} pcs)!`;
    } else {
      const rem = avail - (ud + ux);
      $("ab_uPrev").textContent =
        rem > 0
          ? `Masih lanjut di service: ${rem} pcs`
          : ud + ux > 0
            ? "Semua barang service selesai dicek."
            : "";
    }
  }
  if (mode === "Cek awal" || mode === "Gabungan") {
    const s = n("ab_s"),
      d = n("ab_d"),
      x = n("ab_ax");
    if (isNaN(s) || isNaN(d) || isNaN(x) || s === 0) {
      $("ab_aPrev").textContent = "";
    } else if (d + x > s) {
      $("ab_aPrev").textContent =
        "Diambil + Ditolak tidak boleh melebihi Siap!";
    } else {
      const masuk = s - d - x;
      $("ab_aPrev").textContent =
        masuk > 0
          ? `Masuk service (menunggu cek ulang): ${masuk} pcs`
          : "Semua barang baru langsung lolos/selesai.";
    }
  }
}
function abSync() {
  if (!ambCtx) return;
  const h = hitung(ambCtx.sp);
  const mode = ambCtx.edit ? ambCtx.edit.jenis : $("ab_j").value;
  const showU = mode === "Cek ulang" || mode === "Gabungan";
  const showA = mode === "Cek awal" || mode === "Gabungan";
  $("ab_secU").classList.toggle("hidden", !showU);
  $("ab_secA").classList.toggle("hidden", !showA);
  if (ambCtx.edit) {
    $("ab_info").textContent = `Mengedit catatan ${ambCtx.edit.jenis}.`;
  } else {
    const parts = [];
    if (h.target) parts.push(`Sisa target: ${h.sisa} pcs`);
    if (h.service > 0) parts.push(`Di service: ${h.service} pcs`);
    $("ab_info").textContent =
      parts.join(" · ") +
      (h.service > 0 && mode === "Cek awal"
        ? " — Pilih Gabungan jika sekaligus cek barang perbaikan."
        : "");
  }
  abPreview();
}
function openAmbil(spId) {
  const sp = S.find((x) => x.id === spId);
  if (!sp) return;
  ambCtx = { sp, edit: null };
  const h = hitung(sp);
  $("ambilTitle").textContent = "Catat pengambilan";
  $("ab_wJ").classList.remove("hidden");
  $("ab_t").value = todayStr();
  const sel = $("ab_j");
  sel.querySelector('option[value="Cek ulang"]').disabled = h.service <= 0;
  sel.querySelector('option[value="Gabungan"]').disabled = h.service <= 0;
  sel.value =
    h.service > 0 ? (h.sisa === 0 ? "Cek ulang" : "Gabungan") : "Cek awal";
  ["ab_s", "ab_d", "ab_ax", "ab_ud", "ab_ux", "ab_c"].forEach(
    (i) => ($(i).value = ""),
  );
  $("ab_err").textContent = "";
  abSync();
  $("ambilModal").showModal();
}
function openAmbilEdit(id) {
  const rec = A.find((x) => x.id === id);
  const sp = rec && S.find((x) => x.id === rec.spk);
  if (!rec || !sp) return;
  ambCtx = { sp, edit: rec };
  $("ambilTitle").textContent = `Edit pengambilan (${rec.jenis})`;
  $("ab_wJ").classList.add("hidden");
  $("ab_t").value = rec.tgl || todayStr();
  ["ab_s", "ab_d", "ab_ax", "ab_ud", "ab_ux"].forEach((i) => ($(i).value = ""));
  if (rec.jenis === "Cek awal") {
    $("ab_s").value = rec.siap;
    $("ab_d").value = rec.diambil;
    $("ab_ax").value = rec.ditolak || 0;
  } else {
    $("ab_ud").value = rec.diambil;
    $("ab_ux").value = rec.ditolak || 0;
  }
  $("ab_c").value = rec.catatan || "";
  $("ab_err").textContent = "";
  abSync();
  $("ambilModal").showModal();
}
$("ab_j").onchange = abSync;
["ab_s", "ab_d", "ab_ax", "ab_ud", "ab_ux"].forEach((id) => {
  if ($(id)) $(id).oninput = abPreview;
});
$("abCancel").onclick = () => $("ambilModal").close();
$("abSave").onclick = () =>
  busy($("abSave"), async () => {
    const sp = ambCtx.sp,
      edit = ambCtx.edit,
      mode = edit ? edit.jenis : $("ab_j").value,
      tgl = $("ab_t").value,
      catatan = $("ab_c").value,
      err = (m) => ($("ab_err").textContent = m);
    err("");
    const n = (v) => {
      const x = Number(v || 0);
      return Number.isInteger(x) && x >= 0 ? x : NaN;
    };
    if (!tgl) return err("Tanggal wajib diisi.");
    const h0 = hitung(sp);

    if (edit) {
      let siap = 0,
        diambil = 0,
        ditolak = 0;
      if (mode === "Cek awal") {
        siap = n($("ab_s").value);
        diambil = n($("ab_d").value);
        ditolak = n($("ab_ax").value);
        if ([siap, diambil, ditolak].some(isNaN))
          return err("Jumlah harus angka bulat 0 atau lebih.");
        if (siap === 0) return err("Jumlah siap harus lebih dari 0.");
        if (diambil + ditolak > siap)
          return err("Diambil + Ditolak tidak boleh melebihi Siap.");
      } else {
        diambil = n($("ab_ud").value);
        ditolak = n($("ab_ux").value);
        if ([diambil, ditolak].some(isNaN))
          return err("Jumlah harus angka bulat 0 atau lebih.");
        if (diambil + ditolak === 0)
          return err("Isi jumlah diambil atau ditolak.");
      }
      const sim = A.map((a) =>
        a.id === edit.id ? { ...a, tgl, siap, diambil, ditolak, catatan } : a,
      );
      const A0 = A;
      A = sim;
      const hNew = hitung(sp);
      A = A0;
      if (hNew.service < 0)
        return err("Perubahan ditolak: sisa barang di service menjadi minus.");
      if (
        h0.target > 0 &&
        hNew.terangkut > h0.target &&
        hNew.terangkut > h0.terangkut &&
        !confirm(
          `Total terangkut akan menjadi ${hNew.terangkut} pcs (melebihi target SPK ${h0.target} pcs). Lanjut simpan?`,
        )
      )
        return;
      try {
        const res = await api({
          action: "ambilUpdate",
          id: edit.id,
          tgl,
          siap,
          diambil,
          ditolak,
          catatan,
        });
        const idx = A.findIndex((x) => x.id === edit.id);
        if (idx >= 0) A[idx] = res.rec;
        saveToLocalCache();
        $("ambilModal").close();
        renderAll();
        toast("Catatan pengambilan diperbarui");
      } catch (e) {
        err(e.message);
      }
      return;
    }

    // Create new pickup (Cek awal / Cek ulang / Gabungan)
    let req = null,
      addedDiambil = 0;
    if (mode === "Gabungan") {
      const uDiambil = n($("ab_ud").value),
        uDitolak = n($("ab_ux").value),
        siap = n($("ab_s").value),
        diambil = n($("ab_d").value),
        ditolak = n($("ab_ax").value);
      if ([uDiambil, uDitolak, siap, diambil, ditolak].some(isNaN))
        return err("Jumlah harus angka bulat 0 atau lebih.");
      if (uDiambil + uDitolak === 0)
        return err("Isi jumlah cek ulang (diambil atau ditolak).");
      if (uDiambil + uDitolak > h0.service)
        return err(`Cek ulang melebihi sisa service (${h0.service} pcs).`);
      if (siap === 0) return err("Jumlah siap barang baru harus lebih dari 0.");
      if (diambil + ditolak > siap)
        return err("Diambil + Ditolak barang baru tidak boleh melebihi Siap.");
      addedDiambil = uDiambil + diambil;
      req = {
        action: "ambilSave",
        sid: sp.sid,
        spk: sp.id,
        tgl,
        jenis: "Gabungan",
        uDiambil,
        uDitolak,
        siap,
        diambil,
        ditolak,
        catatan,
      };
    } else if (mode === "Cek ulang") {
      const diambil = n($("ab_ud").value),
        ditolak = n($("ab_ux").value);
      if ([diambil, ditolak].some(isNaN))
        return err("Jumlah harus angka bulat 0 atau lebih.");
      if (diambil + ditolak === 0)
        return err("Isi jumlah diambil atau ditolak.");
      if (diambil + ditolak > h0.service)
        return err(`Cek ulang melebihi sisa service (${h0.service} pcs).`);
      addedDiambil = diambil;
      req = {
        action: "ambilSave",
        sid: sp.sid,
        spk: sp.id,
        tgl,
        jenis: "Cek ulang",
        siap: 0,
        diambil,
        ditolak,
        catatan,
      };
    } else {
      const siap = n($("ab_s").value),
        diambil = n($("ab_d").value),
        ditolak = n($("ab_ax").value);
      if ([siap, diambil, ditolak].some(isNaN))
        return err("Jumlah harus angka bulat 0 atau lebih.");
      if (siap === 0) return err("Jumlah siap harus lebih dari 0.");
      if (diambil + ditolak > siap)
        return err("Diambil + Ditolak tidak boleh melebihi Siap.");
      addedDiambil = diambil;
      req = {
        action: "ambilSave",
        sid: sp.sid,
        spk: sp.id,
        tgl,
        jenis: "Cek awal",
        siap,
        diambil,
        ditolak,
        catatan,
      };
    }

    if (
      h0.target > 0 &&
      h0.terangkut + addedDiambil > h0.target &&
      !confirm(
        `Total terangkut akan menjadi ${h0.terangkut + addedDiambil} pcs (melebihi target SPK ${h0.target} pcs). Lanjut simpan?`,
      )
    )
      return;

    try {
      const res = await api(req);
      const recs = Array.isArray(res.recs) ? res.recs : [res.rec];
      recs.forEach((rec) => A.push(rec));
      saveToLocalCache();
      $("ambilModal").close();
      renderAll();
      toast(
        !h0.selesai && hitung(sp).selesai
          ? "SPK selesai! Tombol SPK baru sudah muncul."
          : mode === "Gabungan"
            ? "Cek ulang & barang baru tersimpan"
            : "Pengambilan tersimpan",
      );
    } catch (e) {
      err(e.message);
    }
  });

// ---------- Modal edit laporan kroscek ----------
let kEditCtx = null,
  FKE = null;
function openKroscekEdit(k) {
  const s = D.find((x) => x.id === k.sid);
  if (!s) return;
  kEditCtx = k;
  $("ke_t").value = ld(k.waktu) || todayStr();
  $("ke_c").value = k.catatan || "";
  $("ke_err").textContent = "";
  $("ke_ph").innerHTML = photoHtml("ke_");
  FKE = initPhotos("ke_", k.foto || [], () => ({
    nama: s.nama,
    lat: s.lat,
    lng: s.lng,
  }));
  $("kroscekModal").showModal();
}
$("keCancel").onclick = () => $("kroscekModal").close();
$("keSave").onclick = () =>
  busy($("keSave"), async () => {
    $("ke_err").textContent = "";
    try {
      const cat = $("ke_c").value.trim(),
        tgl = $("ke_t").value;
      if (!FKE.count() && !cat)
        throw new Error("Isi catatan atau tambahkan foto.");
      const foto = await FKE.upload();
      const res = await api({
        action: "kroscekUpdate",
        id: kEditCtx.id,
        tgl,
        catatan: cat,
        foto,
      });
      const idx = K.findIndex((x) => x.id === kEditCtx.id);
      if (idx >= 0) K[idx] = res.rec;
      saveToLocalCache();
      $("kroscekModal").close();
      renderAll();
      toast("Laporan kroscek diperbarui");
    } catch (e) {
      $("ke_err").textContent = e.message;
    }
  });

document.addEventListener("click", (e) => {
  if (e.target.closest("[data-act]")) return;
  const g = e.target.closest("[data-go]");
  if (!g) return;
  const d = g.dataset;
  if (d.go === "detail") {
    detailId = d.id;
    showView("detail");
    return;
  }
  if (d.st === "SPK") {
    showView("spk");
    return;
  }
  $("stF").value = d.st || "";
  $("q").value = d.q || "";
  page = 1;
  renderRiwayat();
  showView("riwayat");
});

resetInput();

// ===== TANYA AI =====
const AI_KEY = "keliling_ai_chat_v1",
  AI_QKEY = "keliling_ai_kuota_v1",
  AI_REAL = "keliling_ai_real_v1";
let aiLog = [],
  aiBusy = false,
  aiErr = "";
try {
  aiLog = JSON.parse(localStorage.getItem(AI_KEY) || "[]");
  if (!Array.isArray(aiLog)) aiLog = [];
} catch (e) {
  aiLog = [];
}
const aiSave = () => {
  try {
    localStorage.setItem(AI_KEY, JSON.stringify(aiLog.slice(-40)));
  } catch (e) {}
};
const aiHariPT = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const aiRealOn = () => {
  try {
    return localStorage.getItem(AI_REAL) === "1";
  } catch (e) {
    return false;
  }
};
const aiRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const aiFmt = (s) =>
  esc(s)
    .replace(/^#{1,3}[ \t]+(.+)$/gm, "<h4>$1</h4>")
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/^[ \t]*[-*] /gm, "• ")
    .replace(/\n{3,}/g, "\n\n");

// Kode klien ("Klien 1", ...) stabil menurut urutan ID. Dipakai untuk menyamarkan nama sebelum dikirim.
function aiNames() {
  const rows = D.filter(
    (r) =>
      !String(r.id).startsWith("draft_") &&
      String(r.nama || "").trim().length >= 3,
  )
    .slice()
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const byName = new Map(),
    byCode = new Map(),
    byId = new Map();
  rows.forEach((r, i) => {
    const n = r.nama.trim().toLowerCase(),
      code = "Klien " + (i + 1);
    byId.set(r.id, code);
    byCode.set(code, r);
    if (!byName.has(n)) byName.set(n, { code, r });
  });
  const names = [...byName.keys()].sort((a, b) => b.length - a.length);
  const rx = names.length
    ? new RegExp(
        "(^|[^\\p{L}\\p{N}])(" +
          names.map(aiRx).join("|") +
          ")(?![\\p{L}\\p{N}])",
        "giu",
      )
    : null;
  return { rx, byName, byCode, byId };
}
// Buang link dan nomor telepon, lalu ganti nama klien dengan kode
function aiMasking(teks, M, real) {
  let s = String(teks || "")
    .replace(/https?:\/\/\S+/g, "[link]")
    .replace(/\+?\d[\d\s().-]{7,}\d/g, (x) =>
      x.replace(/\D/g, "").length >= 9 && !/^\d{4}-\d{2}-\d{2}/.test(x)
        ? "[no hp]"
        : x,
    );
  if (!real && M.rx)
    s = s.replace(M.rx, (m, pre, nm) => {
      const e = M.byName.get(nm.toLowerCase());
      return e ? pre + e.code : m;
    });
  return s;
}
const aiUnmask = (teks, M, real) =>
  real
    ? teks
    : String(teks).replace(/Klien (\d+)/g, (m, n) => {
        const r = M.byCode.get("Klien " + n);
        return r ? r.nama : m;
      });
function aiMention(teks, M) {
  const out = [],
    seen = new Set();
  if (!M.rx) return out;
  String(teks).replace(M.rx, (m, pre, nm) => {
    const e = M.byName.get(nm.toLowerCase());
    if (e && !seen.has(e.code)) {
      seen.add(e.code);
      out.push(e.r);
    }
    return m;
  });
  return out;
}

// Data yang disisipkan ke prompt: angka ringkas + detail klien yang disebut (maks 3)
function aiKonteks(men, M, real, luas, teks) {
  const today = todayStr(),
    m = (t) => aiMasking(t, M, real),
    cd = (r) => (real ? r.nama : M.byId.get(r.id) || "Klien ?"),
    pendek = (t, n) =>
      m(t || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, n),
    q = String(teks || "").toLowerCase(),
    tKros = luas || /kroscek|laporan/.test(q),
    tSpk = /spk|supplier|target|kualitas|lolos|retur|tempo/.test(q),
    rows = D.filter((r) => !String(r.id).startsWith("draft_")),
    sup = rows.filter((r) => r.status === "SPK"),
    belumFu = rows
      .filter(
        (r) => r.fu && !r.fuDone && r.fu <= today && FU_ST.includes(r.status),
      )
      .sort((a, b) => a.fu.localeCompare(b.fu)),
    sudahFu = rows.filter((r) => r.fuDone === today),
    nantiFu = rows
      .filter(
        (r) => r.fu && !r.fuDone && r.fu > today && FU_ST.includes(r.status),
      )
      .sort((a, b) => a.fu.localeCompare(b.fu)),
    jk = sup.map((r) => ({ r, j: jadwalK(r) })).filter((x) => x.j),
    kHariIni = jk.filter((x) => x.j.hari.length && x.j.hariIni),
    kBelum = kHariIni.filter((x) => !x.j.sudah),
    lapHariIni = K.filter((k) => ld(k.waktu) === today),
    due = sup
      .map((r) => ({ r, i: spkInfo(r.id) }))
      .filter((x) => x.i && !x.i.done && x.i.d <= 14)
      .sort((a, b) => a.i.d - b.i.d),
    svc = sup
      .map((r) => ({
        r,
        n: sOf(r.id).reduce((a, s) => a + hitung(s).service, 0),
        t: umurService(r.id),
      }))
      .filter((x) => x.n > 0)
      .sort((a, b) => (a.t || "").localeCompare(b.t || "")),
    L = [];

  L.push(
    "RINGKASAN (sudah dihitung aplikasi, pakai apa adanya)",
    "Hari ini: " + HARI[dow(today)] + ", " + today,
    "Total klien: " +
      rows.length +
      " (" +
      STATUS.map(
        (s) => s + " " + rows.filter((r) => r.status === s).length,
      ).join(", ") +
      ")",
    "Jumlah supplier (klien berstatus SPK): " + sup.length,
    (() => {
      const spAll = S.filter((sp) => rows.some((r) => r.id === sp.sid));
      let tT = 0, tK = 0, tS = 0, tSv = 0, tRj = 0, nDone = 0;
      spAll.forEach((sp) => {
        const h = hitung(sp);
        tT += h.target; tK += h.terangkut; tS += h.sisa; tSv += h.service; tRj += h.ditolak;
        if (h.selesai) nDone++;
      });
      const pct = tT ? Math.min(100, Math.round((tK / tT) * 100)) : 0;
      return `TOTAL SELURUH SPK: ${spAll.length} SPK (${nDone} selesai, ${spAll.length - nDone} berjalan) | Total barang SPK: ${tT} pcs | Sudah dikirim: ${tK} pcs (${pct}%) | Sisa: ${tS} pcs | Di service: ${tSv} pcs | Ditolak: ${tRj} pcs`;
    })(),
    "Follow-up BELUM dikunjungi (jatuh tempo/terlambat): " + belumFu.length,
  );
  belumFu
    .slice(0, 15)
    .forEach((r) =>
      L.push(
        "- " +
          cd(r) +
          " (" +
          r.status +
          ", jadwal " +
          r.fu +
          (r.fu < today
            ? ", terlambat " + dayDiff(r.fu, today) + " hari"
            : ", hari ini") +
          ")",
      ),
    );
  L.push("Follow-up SUDAH dikunjungi hari ini: " + sudahFu.length);
  sudahFu
    .slice(0, 15)
    .forEach((r) => L.push("- " + cd(r) + " (" + r.status + ")"));
  L.push("Follow-up mendatang: " + nantiFu.length);
  nantiFu
    .slice(0, 8)
    .forEach((r) =>
      L.push("- " + cd(r) + " (" + r.status + ", jadwal " + r.fu + ")"),
    );
  L.push(
    "Kroscek dijadwalkan hari ini: " +
      kHariIni.length +
      " (sudah " +
      (kHariIni.length - kBelum.length) +
      ", belum " +
      kBelum.length +
      ")",
  );
  kBelum.slice(0, 15).forEach((x) => L.push("- belum dikroscek: " + cd(x.r)));
  L.push(
    "Supplier yang hari kroscek-nya belum diatur: " +
      jk.filter((x) => !x.j.hari.length).length,
  );
  L.push("Laporan kroscek dibuat hari ini: " + lapHariIni.length);
  lapHariIni.slice(0, 10).forEach((k) => {
    const r = D.find((x) => x.id === k.sid);
    if (r)
      L.push("- " + cd(r) + ": " + pendek(k.catatan || "(tanpa catatan)", 100));
  });
  L.push("SPK jatuh tempo dalam 14 hari atau terlambat: " + due.length);
  due.slice(0, 10).forEach((x) => L.push("- " + cd(x.r) + ": " + x.i.txt));
  L.push(
    "Barang menunggu cek ulang (service): " +
      svc.reduce((a, x) => a + x.n, 0) +
      " pcs di " +
      svc.length +
      " supplier",
  );
  svc
    .slice(0, 10)
    .forEach((x) =>
      L.push(
        "- " +
          cd(x.r) +
          ": " +
          x.n +
          " pcs, " +
          (x.t ? Math.max(0, dayDiff(x.t, today)) : 0) +
          " hari menunggu",
      ),
    );

  // Data tambahan sesuai topik, hanya bila tidak ada nama klien yang disebut
  if (!men.length) {
    if (tKros) {
      L.push("", "KROSCEK TERAKHIR PER SUPPLIER");
      sup.slice(0, 20).forEach((r) => {
        const ks = kOf(r.id)
          .slice()
          .sort((a, b) => b.waktu.localeCompare(a.waktu));
        L.push(
          "- " +
            cd(r) +
            ": " +
            (ks.length
              ? ld(ks[0].waktu) +
                " " +
                pendek(ks[0].catatan || "(tanpa catatan)", 140) +
                " [" +
                ks.length +
                " laporan]"
              : "belum pernah dikroscek"),
        );
      });
    }
    if (tSpk) {
      L.push("", "SPK DAN KUALITAS PER SUPPLIER");
      sup.slice(0, 20).forEach((r) => {
        const i = spkInfo(r.id),
          qk = kualitasSupplier(r.id);
        L.push(
          "- " +
            cd(r) +
            ": " +
            (i ? i.txt : "data SPK belum diisi") +
            (qk
              ? "; lolos " +
                qk.pLolos +
                "%, service " +
                qk.pSvc +
                "%, retur " +
                qk.pRej +
                "%"
              : ""),
        );
      });
    }
  }

  // Analisis tambahan sesuai topik pertanyaan (semua dihitung aplikasi)
  const tRank = tSpk || /bermasalah|masalah|peringkat|ranking|terbaik|terburuk|paling|perhatian|macet/.test(q),
    tRute = /rute|kunjung|jalan|prioritas|rencana|urut|hari ini/.test(q),
    tTren = /tren|naik|turun|minggu|bulan|perkembangan|statistik|rekap/.test(q),
    tProspek = /prospek|hubungi|lama|janji|minggu|bulan|tertarik|ragu|follow|tawar|potensial|siap|kandidat/.test(q),
    tPerhatian = tRank || tKros || tRute || /bos|atasan|rekap|laporan|risiko|deadline/.test(q),
    tDeadline = /risiko|deadline|terlambat|telat|rekap|laporan|bos|atasan|spk/.test(q),
    tKandidat = /kandidat|spk baru|potensial|rekomendasi|naikkan|siap ambil/.test(q);

  if (tDeadline) {
    const risks = [];
    sup.forEach((r) => {
      sOf(r.id).forEach((sp, idx) => {
        const h = hitung(sp);
        if (h.selesai) return;
        const sisaHari = dayDiff(today, sp.selesai);
        const ks = kOfSpk(sp.id).slice().sort((a, b) => b.waktu.localeCompare(a.waktu));
        const lastK = ks.length ? ld(ks[0].waktu) : "belum ada";
        const rate = sisaHari > 0 ? (h.sisa / sisaHari).toFixed(1) : "lewat deadline";
        const level =
          sisaHari < 0
            ? "TINGGI (terlambat)"
            : sisaHari <= 7 && h.sisa > 0
              ? "TINGGI (mepet)"
              : sisaHari <= 14 && h.target > 0 && h.sisa / h.target >= 0.5
                ? "SEDANG"
                : "AMAN";
        risks.push({
          sisaHari,
          txt: `${cd(r)} SPK ke-${idx + 1} [${level}]: ${h.terangkut}/${h.target} pcs (sisa ${h.sisa} pcs, service ${h.service} pcs), deadline ${sp.selesai} (${sisaHari >= 0 ? "sisa " + sisaHari + " hari, perlu " + rate + " pcs/hari" : "terlambat " + -sisaHari + " hari"}), kroscek terakhir ${lastK}`,
        });
      });
    });
    L.push("", "RISIKO DEADLINE SPK BERJALAN (dihitung aplikasi)");
    risks
      .sort((a, b) => a.sisaHari - b.sisaHari)
      .slice(0, 12)
      .forEach((x, i) => L.push(`${i + 1}. ${x.txt}`));
    if (!risks.length) L.push("(tidak ada SPK berjalan)");
  }

  if (tKandidat) {
    const cands = rows
      .filter((r) => r.status === "Siap Ambil" || r.status === "Tertarik")
      .map((r) => {
        let score = r.status === "Siap Ambil" ? 50 : 10;
        if (r.estimasi && r.estimasi !== "-") score += 15;
        if (r.hp) score += 10;
        if (r.lat != null && r.lng != null) score += 5;
        if (/siap|mau|tertarik|selesai|lancar|ambil/i.test(r.catatan || "")) score += 10;
        if (/tidak bisa|tolak|ribet|tanpa|kurang/i.test(r.catatan || "")) score -= 10;
        return { r, score };
      })
      .sort((a, b) => b.score - a.score);
    L.push("", "KANDIDAT SPK BARU (Siap Ambil & Tertarik paling potensial)");
    cands.slice(0, 12).forEach((x, i) =>
      L.push(`${i + 1}. ${cd(x.r)} (${x.r.status}, ${pendek(x.r.alamat || "-", 25)}, est ${x.r.estimasi || "-"}): ${pendek(x.r.catatan || "(tanpa catatan)", 110)}`),
    );
    if (!cands.length) L.push("(belum ada kandidat Siap Ambil / Tertarik)");
  }

  // Deteksi pertanyaan berdasarkan wilayah/alamat (mis. "di Bondo", "Karanggondang", "Tawar")
  const areaStop = new Set(["yang", "dari", "untuk", "dengan", "belum", "sudah", "tidak", "masih", "kalau", "karena", "lewat", "tahu", "daerah", "area", "desa", "klien", "supplier"]);
  const areaTokens = new Set();
  rows.forEach((r) => {
    String(r.alamat || "")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !areaStop.has(w))
      .forEach((w) => areaTokens.add(w));
  });
  const matchedAreas = [...areaTokens].filter((w) => q.includes(w)).slice(0, 2);
  matchedAreas.forEach((area) => {
    const hit = rows.filter((r) => String(r.alamat || "").toLowerCase().includes(area));
    if (hit.length) {
      L.push("", `KLIEN DI AREA "${area.toUpperCase()}" (${hit.length} klien)`);
      hit.slice(0, 15).forEach((r) =>
        L.push(
          `- ${cd(r)} | ${r.status} | ${pendek(r.alamat, 40)} | fu ${r.fu || "-"}${r.fuDone ? " (sudah " + r.fuDone + ")" : ""}${r.catatan ? " | " + pendek(r.catatan, 120) : ""}`,
        ),
      );
    }
  });

  if (tProspek) {
    const prospek = rows
      .filter((r) => FU_ST.includes(r.status) && (!r.fu || r.fuDone || r.fu <= today))
      .map((r) => {
        const refTgl = r.fuDone || ld(r.waktu);
        const umur = refTgl ? Math.max(0, dayDiff(refTgl, today)) : 0;
        const janji = /minggu|bulan|konfirmasi|orderan|selesai|kabari|tukang/i.test(r.catatan || "");
        return { r, umur, janji };
      })
      .filter((x) => x.umur >= 10 || x.janji)
      .sort((a, b) => (b.janji - a.janji) || (b.umur - a.umur));
    L.push("", "PROSPEK SIAP DIHUBUNGI LAGI (Tertarik/Ragu-ragu tanpa jadwal mendatang)");
    prospek.slice(0, 12).forEach((x, i) =>
      L.push(
        `${i + 1}. ${cd(x.r)} (${x.r.status}, ${pendek(x.r.alamat || "-", 25)}, ${x.umur} hari sejak update terakhir): ${pendek(x.r.catatan || "(tanpa catatan)", 110)}`,
      ),
    );
    if (!prospek.length) L.push("(tidak ada prospek tertunda)");
  }

  if (tPerhatian) {
    const warn = [];
    sup.forEach((r) => {
      const i = spkInfo(r.id);
      if (!i || i.done) return;
      const reasons = [];
      const ks = kOf(r.id).slice().sort((a, b) => b.waktu.localeCompare(a.waktu));
      const lastK = ks.length ? ld(ks[0].waktu) : "";
      const kAge = lastK ? Math.max(0, dayDiff(lastK, today)) : 999;
      if (!lastK) reasons.push("belum pernah dikroscek");
      else if (kAge >= 7) reasons.push(`terakhir kroscek ${kAge} hari lalu (${lastK})`);
      if (i.d < 0) reasons.push(`SPK terlambat ${-i.d} hari (${i.h.terangkut}/${i.h.target} pcs)`);
      else if (i.d <= 10 && i.h.target > 0 && i.h.sisa / i.h.target >= 0.4)
        reasons.push(`deadline ${i.d} hari lagi tapi masih kurang ${i.h.sisa}/${i.h.target} pcs`);
      const svAge = umurService(r.id);
      if (i.h.service > 0 && svAge && dayDiff(svAge, today) >= 5)
        reasons.push(`${i.h.service} pcs di service selama ${dayDiff(svAge, today)} hari`);
      const qk = kualitasSupplier(r.id);
      if (qk && qk.pLolos < 80) reasons.push(`kualitas lolos rendah (${qk.pLolos}%)`);
      if (reasons.length) warn.push({ r, reasons, score: reasons.length * 10 + Math.min(kAge, 30) });
    });
    L.push("", "SUPPLIER BUTUH PERHATIAN (dihitung aplikasi)");
    warn
      .sort((a, b) => b.score - a.score)
      .slice(0, 10)
      .forEach((w, idx) => L.push(`${idx + 1}. ${cd(w.r)}: ${w.reasons.join("; ")}`));
    if (!warn.length) L.push("(semua supplier aktif dalam kondisi lancar)");
  }

  if (tRank) {
    const rk = sup
      .map((r) => ({ r, qk: kualitasSupplier(r.id) }))
      .filter((x) => x.qk)
      .sort((a, b) => a.qk.pLolos - b.qk.pLolos);
    L.push("", "PERINGKAT KUALITAS SUPPLIER (dari lolos terendah)");
    rk.slice(0, 15).forEach((x, i) =>
      L.push(`${i + 1}. ${cd(x.r)}: lolos ${x.qk.pLolos}%, service ${x.qk.pSvc}%, retur ${x.qk.pRej}% dari ${x.qk.total} pcs`),
    );
    if (!rk.length) L.push("(belum ada data pengambilan)");
  }
  if (tTren) {
    L.push("", "TREN KLIEN BARU PER MINGGU (mulai Senin)");
    for (let i = 3; i >= 0; i--) {
      const s = addDays(today, -(((dow(today) + 6) % 7) + i * 7)),
        e = addDays(s, 7);
      L.push(s + ": " + rows.filter((r) => { const t = ld(r.waktu); return t >= s && t < e; }).length + " klien baru");
    }
    const bln = {};
    A.forEach((a) => {
      const k = a.tgl.slice(0, 7);
      bln[k] = bln[k] || { d: 0, x: 0 };
      bln[k].d += a.diambil;
      bln[k].x += a.ditolak;
    });
    Object.keys(bln).sort().slice(-4).forEach((k) =>
      L.push(`Pengambilan ${k}: diambil ${bln[k].d} pcs, ditolak ${bln[k].x} pcs`),
    );
  }
  if (tRute) {
    const pr = {};
    const tambah = (r, poin, ket) => {
      pr[r.id] = pr[r.id] || { r, p: 0, k: [] };
      pr[r.id].p += poin;
      pr[r.id].k.push(ket);
    };
    belumFu.forEach((r) =>
      tambah(r, 2 + Math.min(5, Math.max(0, dayDiff(r.fu, today))),
        "follow-up " + (r.fu < today ? "terlambat " + dayDiff(r.fu, today) + " hari" : "hari ini")),
    );
    kBelum.forEach((x) => tambah(x.r, 3, "jadwal kroscek hari ini"));
    svc.forEach((x) => {
      if (x.t && dayDiff(x.t, today) >= 7)
        tambah(x.r, 3, x.n + " pcs menunggu cek ulang " + dayDiff(x.t, today) + " hari");
    });
    due.forEach((x) => tambah(x.r, x.i.d < 0 ? 4 : 2, x.i.txt));
    L.push("", "PRIORITAS KUNJUNGAN (skor dihitung aplikasi, makin tinggi makin mendesak)");
    Object.values(pr)
      .sort((a, b) => b.p - a.p)
      .slice(0, 10)
      .forEach((x, i) =>
        L.push(`${i + 1}. ${cd(x.r)} [skor ${x.p}]${jarakInfo(x.r)}: ${x.k.join("; ")}`),
      );
    if (!Object.keys(pr).length) L.push("(tidak ada yang mendesak hari ini)");
  }

  // Detail klien yang disebut di percakapan (maks 3)
  men.forEach((r) => {
    L.push("", "DETAIL KLIEN: " + cd(r), "Status: " + r.status);
    if (r.alamat) L.push("Wilayah/alamat: " + pendek(r.alamat, 80));
    if (r.estimasi && r.estimasi !== "-")
      L.push("Estimasi kirim/minggu: " + m(r.estimasi));
    if (r.fu)
      L.push(
        "Follow-up: " +
          r.fu +
          (r.fuDone
            ? " (sudah dikunjungi " + r.fuDone + ")"
            : r.fu < today
              ? " (terlambat)"
              : ""),
      );
    const w = ld(r.waktu);
    if (w) L.push("Dicatat " + Math.max(0, dayDiff(w, today)) + " hari lalu");
    if (r.catatan) L.push("Catatan: " + m(r.catatan).slice(0, 600));
    if (r.status === "SPK") {
      const i = spkInfo(r.id);
      if (i) L.push("SPK terakhir: " + i.txt);
      const ss = sOf(r.id),
        off = Math.max(0, ss.length - 3);
      ss.slice(-3).forEach((s, n) => {
        const h = hitung(s);
        L.push(
          `SPK ke-${off + n + 1}: target ${h.target}, terangkut ${h.terangkut}, di service ${h.service}, ditolak ${h.ditolak}, ${statusSpk(h)}`,
        );
      });
      const qk = kualitasSupplier(r.id);
      if (qk)
        L.push(
          `Kualitas: ${qk.pLolos}% lolos, ${qk.pSvc}% service, ${qk.pRej}% retur dari ${qk.total} pcs`,
        );
      const j = jadwalK(r);
      if (j) L.push("Jadwal kroscek: " + jadwalTxt(j));
      const ks = kOf(r.id)
        .slice()
        .sort((a, b) => b.waktu.localeCompare(a.waktu));
      L.push("Jumlah laporan kroscek: " + ks.length);
      ks.slice(0, 3).forEach((k) =>
        L.push(
          "Kroscek " +
            ld(k.waktu) +
            ": " +
            m(k.catatan || "(tanpa catatan)").slice(0, 300),
        ),
      );
    }
  });

  // Snapshot semua klien, satu baris per klien, dibatasi ukurannya
  L.push("", "DAFTAR KLIEN (ringkas, " + rows.length + " klien)");
  let used = L.join("\n").length,
    n = 0;
  for (const r of rows) {
    const line =
      "- " +
      cd(r) +
      " | " +
      r.status +
      (r.alamat ? " | " + pendek(r.alamat, 30) : "") +
      " | est " +
      (r.estimasi && r.estimasi !== "-" ? m(r.estimasi) : "-") +
      " | fu " +
      (r.fu || "-") +
      (r.fuDone ? " (sudah " + r.fuDone + ")" : "") +
      " | dicatat " +
      ld(r.waktu) +
      (r.catatan ? " | " + pendek(r.catatan, 75) : "");
    if (used + line.length > 13000) break;
    L.push(line);
    used += line.length + 1;
    n++;
  }
  if (n < rows.length)
    L.push("(daftar dipotong: " + n + " dari " + rows.length + " klien)");
  return L.join("\n").slice(0, 15000);
}

// Pisahkan blok JSON usulan di akhir jawaban (dipakai tombol "Pakai ini")
function aiParse(t) {
  const m = String(t).match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```\s*$/i);
  if (!m) return { t: String(t).trim(), j: null };
  let j = null;
  try {
    j = JSON.parse(m[1]);
  } catch (e) {}
  if (!j || typeof j !== "object") return { t: String(t).trim(), j: null };
  return { t: String(t).slice(0, m.index).trim(), j };
}

async function aiKirim(teks) {
  teks = teks.trim();
  if (!teks || aiBusy) return;
  aiBusy = true;
  aiErr = "";
  const real = aiRealOn(),
    M = aiNames();
  aiLog.push({ r: "u", t: teks, ts: Date.now() });
  aiSave();
  aiDraw();
  aiNet();
  try {
        aiThinkStart(teks);
    const men = [];
    for (const x of aiLog
      .filter((x) => x.r === "u")
      .slice(-4)
      .reverse()) {
      aiMention(x.t, M).forEach((r) => {
        if (!men.some((y) => y.id === r.id)) men.push(r);
      });
      if (men.length >= 3) break;
    }
    const mentioned = men.slice(0, 3);
    const hist = aiLog
      .slice(-10)
      .map((x) => ({ r: x.r, t: aiMasking(x.t, M, real) }));
    const berat = aiBerat(teks);
    const res = await api({
      action: "ai",
      pesan: hist,
            konteks: aiKonteks(mentioned, M, real, berat, teks),
      pref: aiMasking(aiPref(), M, real),
      berat,
    });
    const p = aiParse(res.teks);
    let j = null;
    if (p.j) {
      j = {};
      if (Array.isArray(p.j.massal)) {
        const seen = new Set();
        j.massal = p.j.massal
          .slice(0, 30)
          .map((e) => {
            const k = String((e && e.klien) || "").trim();
            const r =
              M.byCode.get(k) || (M.byName.get(k.toLowerCase()) || {}).r;
            const c =
              e && typeof e.catatan === "string" ? e.catatan.trim() : "";
            // lewati yang tidak dikenal, kembar, kosong, atau mengandung placeholder (link/no hp asli bisa hilang)
            if (!r || seen.has(r.id) || !c || /\[link\]|\[no hp\]/i.test(c))
              return null;
            seen.add(r.id);
            return { id: r.id, catatan: aiUnmask(c, M, real).slice(0, 800) };
          })
          .filter(Boolean);
        if (!j.massal.length) delete j.massal;
      }
            if (Array.isArray(p.j.aksi)) {
        const ok = /^\d{4}-\d{2}-\d{2}$/;
        j.aksi = p.j.aksi
          .slice(0, 10)
          .map((e) => {
            const k = String((e && e.klien) || "").trim(),
              r = M.byCode.get(k) || (M.byName.get(k.toLowerCase()) || {}).r;
            if (!r || String(r.id).startsWith("draft_")) return null;
            const a = { id: r.id, jenis: String(e.jenis) };
            if (a.jenis === "followup") {
              if (!ok.test(String(e.tanggal)) || !FU_ST.includes(r.status)) return null;
              a.tanggal = e.tanggal;
            } else if (a.jenis === "dikunjungi") {
              if (!r.fu || r.fuDone) return null;
            } else if (a.jenis === "kroscek_hari") {
              const h = String(e.hari || "").split(",").map((x) => x.trim()).filter(Boolean);
              if (r.status !== "SPK" || !h.length || h.some((x) => !/^[0-6]$/.test(x)) || new Set(h).size !== h.length) return null;
              a.hari = h.sort().join(",");
            } else if (a.jenis === "status") {
              if (!STATUS.includes(e.status) || e.status === "SPK" || e.status === r.status || r.status === "SPK") return null;
              a.status = e.status;
            } else if (a.jenis === "spk_draft") {
              if (!["Siap Ambil", "SPK"].includes(r.status) || !ok.test(String(e.mulai)) || !ok.test(String(e.selesai))) return null;
              a.mulai = e.mulai;
              a.selesai = e.selesai;
              a.target = Number.isInteger(Number(e.target)) && Number(e.target) > 0 ? Number(e.target) : "";
            } else return null;
            return a;
          })
          .filter(Boolean);
        if (!j.aksi.length) delete j.aksi;
      }
      if (typeof p.j.catatan === "string")
        j.catatan = aiUnmask(p.j.catatan, M, real);
      if (STATUS.includes(p.j.status)) j.status = p.j.status;
      if (typeof p.j.estimasi === "string") j.estimasi = p.j.estimasi;
    }
    aiLog.push({
      r: "m",
      t: aiUnmask(p.t, M, real),
      j,
      ids: mentioned.map((r) => r.id),
      ts: Date.now(),
    });
    aiSave();
    if (res.sisa)
      try {
        localStorage.setItem(
          AI_QKEY,
          JSON.stringify({
            hari: aiHariPT(),
            t: res.sisa.total,
            b: res.sisa.berat,
            cad: !!res.cad,
          }),
        );
      } catch (e) {}
  } catch (e) {
    aiErr =
      !navigator.onLine || /fetch|network|failed/i.test(e.message)
        ? "Tidak bisa terhubung ke server. Periksa sinyal lalu coba lagi."
        : e.message;
  } finally {
    clearInterval(aiTimer);
    aiTimer = null;
    aiBusy = false;
    aiNet();
    aiQuota();
    aiDraw();
  }
}

const aiBerat = (t) => /rangkum|ringkas|kroscek|kualitas|laporan|rencana|prioritas|bermasalah|analisis|tren|prospek|perhatian|macet|bos|atasan|risiko|deadline|kandidat/i.test(t);
const AI_PREF = "keliling_ai_pref_v1";
const aiPref = () => {
  try { return localStorage.getItem(AI_PREF) || ""; } catch (e) { return ""; }
};

// Teks tahap "berpikir" yang berganti sesuai lama menunggu
let aiTimer = null;
function aiThinkStart(teks) {
  const t0 = Date.now(),
    tahap = aiBerat(teks)
      ? [[0, "Membaca data kroscek & SPK…"], [4, "Menghitung peringkat & prioritas…"], [9, "Menyusun analisis…"], [18, "Masih berpikir, analisisnya cukup berat…"], [30, "Server sibuk, mencoba model cadangan…"]]
      : [[0, "Membaca data keliling…"], [3, "Menganalisis…"], [7, "Menyusun jawaban…"], [15, "Masih berpikir…"], [28, "Server sibuk, mencoba model cadangan…"]];
  clearInterval(aiTimer);
  aiTimer = setInterval(() => {
    const el = $("aiStage"),
      sc = $("aiSec");
    if (!el) return;
    const s = Math.floor((Date.now() - t0) / 1000);
    let tx = tahap[0][1];
    tahap.forEach(([a, b]) => { if (s >= a) tx = b; });
    el.textContent = tx;
    if (sc) sc.textContent = s >= 3 ? s + " dtk" : "";
  }, 500);
}

// Aksi usulan AI: selalu lewat konfirmasi dulu
function aiAksiTeks(a, r) {
  return a.jenis === "followup" ? `${r.nama}: follow-up ${a.tanggal}`
    : a.jenis === "dikunjungi" ? `${r.nama}: tandai sudah dikunjungi`
    : a.jenis === "kroscek_hari" ? `${r.nama}: kroscek tiap ${a.hari.split(",").map((h) => HARI[h]).join(", ")}`
    : a.jenis === "status" ? `${r.nama}: status menjadi ${a.status}`
    : `${r.nama}: buka draft SPK`;
}
function aiJalankan(x, btn) {
  const L = (x.j.aksi || [])
    .map((a) => ({ a, r: D.find((d) => d.id === a.id) }))
    .filter((o) => o.r);
  if (!L.length) return toast("Klien tidak ditemukan lagi.");
  if (!confirm("Jalankan aksi berikut?\n\n" + L.map((o) => "- " + aiAksiTeks(o.a, o.r)).join("\n"))) return;
  busy(btn, async () => {
    let ok = 0, gagal = 0, spk = null;
    for (const { a, r } of L) {
      try {
        if (a.jenis === "followup" || a.jenis === "status") {
          const res = await api({
            action: "update",
            ...payload(r),
            ...(a.jenis === "followup" ? { fu: a.tanggal } : { status: a.status }),
          });
          const i = D.findIndex((d) => d.id === r.id);
          if (i >= 0) D[i] = res.rec;
        } else if (a.jenis === "dikunjungi") {
          const res = await api({ action: "fuDone", id: r.id, done: true });
          r.fuDone = res.fuDone;
        } else if (a.jenis === "kroscek_hari") {
          const res = await api({ action: "kSet", id: r.id, hari: a.hari });
          r.kHari = res.kHari;
          r.kNext = "";
        } else if (a.jenis === "spk_draft") {
          if (!spk) spk = { r, a };
          continue;
        }
        ok++;
      } catch (e) {
        gagal++;
      }
    }
    saveToLocalCache();
    if (!gagal) { x.done = true; aiSave(); }
    renderAll();
    aiDraw();
    if (spk) {
      openSpk(spk.r.id, null, spk.r.status !== "SPK");
      $("sp_m").value = spk.a.mulai;
      $("sp_s").value = spk.a.selesai;
      $("sp_t").value = spk.a.target || "";
      toast("Draft SPK dibuka. Periksa dulu, lalu tekan Simpan SPK.");
    } else {
      toast(gagal ? `${ok} berhasil, ${gagal} gagal. Tekan lagi untuk mengulang.` : `${ok} aksi dijalankan`);
    }
  });
}

function aiDraw() {
  const box = $("aiLog");
  if (!box) return;
  let h = aiLog
    .map((x, i) => {
      if (x.r === "u") return `<div class="ai-msg u">${esc(x.t)}</div>`;
      const c =
        x.ids && x.ids.length === 1 ? D.find((d) => d.id === x.ids[0]) : null;
      return `<div class="ai-msg m"><div>${aiFmt(x.t)}</div><div class="ai-acts">
      <button type="button" class="btn-s sm ai-ico" data-ai="copy" data-i="${i}" title="Salin" aria-label="Salin"><svg viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></button>
      ${x.j && x.j.aksi ? (x.done ? `<button type="button" class="btn-s sm" disabled>Aksi sudah dijalankan</button>` : `<button type="button" class="sm" data-ai="aksi" data-i="${i}">Jalankan ${x.j.aksi.length} aksi</button>`) : x.j && x.j.massal ? (x.done ? `<button type="button" class="btn-s sm" disabled>Sudah diterapkan</button>` : `<button type="button" class="sm" data-ai="massal" data-i="${i}">Terapkan ${x.j.massal.length} catatan</button>`) : x.j && !(x.ids && x.ids.length > 1) && (x.j.catatan != null || x.j.status || x.j.estimasi != null) ? `<button type="button" class="sm" data-ai="pakai" data-i="${i}">Pakai ini</button>` : ""}
      ${c && c.hp ? `<button type="button" class="btn-s sm" data-ai="wa" data-i="${i}">Buka WA</button>` : ""}
      ${c && c.lat != null && c.lng != null ? `<button type="button" class="btn-s sm" data-ai="peta" data-i="${i}">Lihat di Peta</button>` : ""}
      ${c && (c.status === "SPK" || sOf(c.id).length || kOf(c.id).length) ? `<button type="button" class="btn-s sm" data-ai="detail" data-i="${i}">Buka Supplier</button>` : ""}
    </div></div>`;
    })
    .join("");
  if (!h && !aiBusy && !aiErr) h = aiWelcome();
  if (aiBusy)
    h += `<div class="ai-msg m wait"><span class="dots"><i></i><i></i><i></i></span><span class="ai-stage" id="aiStage">Membaca data keliling…</span><span class="ai-sec" id="aiSec"></span></div>`;
  if (aiErr) h += `<div class="ai-msg m err">${esc(aiErr)}</div>`;
  box.innerHTML = h;
  box.scrollTop = box.scrollHeight;
}
function aiWelcome() {
  const t = todayStr(),
    rows = D.filter((r) => !String(r.id).startsWith("draft_")),
    sup = rows.filter((r) => r.status === "SPK"),
    fu = rows.filter(
      (r) => r.fu && !r.fuDone && r.fu <= t && FU_ST.includes(r.status),
    ).length,
    kr = sup
      .map((r) => jadwalK(r))
      .filter((j) => j && j.hari.length && j.hariIni && !j.sudah).length;
  return `<div class="ai-empty"><div class="ai-hero">✦</div><b>Halo! Mau dibantu apa hari ini?</b>
    <p class="muted">Saya membaca ringkasan data keliling kamu: follow-up, kroscek, SPK, dan barang di service.</p>
    <div class="ai-mini"><div><b>${fu}</b><span>Belum dikunjungi</span></div><div><b>${kr}</b><span>Kroscek hari ini</span></div><div><b>${sup.length}</b><span>Supplier</span></div></div>
    <p class="muted">Pilih saran di bawah, atau sebut nama klien supaya hasilnya bisa langsung dipakai di form.</p></div>`;
}
function aiQuota() {
  let q = null;
  try {
    q = JSON.parse(localStorage.getItem(AI_QKEY) || "null");
  } catch (e) {}
  $("aiQuota").textContent =
    !q || q.hari !== aiHariPT()
      ? "Kuota hari ini: belum terpakai (perkiraan)"
      : `Sisa kuota hari ini ±${q.t} pesan · ringkasan ±${q.b}` +
        (q.cad ? " · mode cadangan" : "");
}
function aiNet() {
  const off = !navigator.onLine;
  $("aiIn").disabled = off;
  $("aiSend").disabled = off || aiBusy;
  $("aiIn").placeholder = off
    ? "Offline: Tanya AI butuh internet"
    : aiBusy
      ? "AI sedang berpikir…"
      : "Tulis pesan...";
}
const aiGrow = () => {
  const t = $("aiIn");
  t.style.height = "auto";
  t.style.height = Math.min(120, t.scrollHeight) + "px";
};
function renderAi() {
  aiQuota();
  aiNet();
  aiDraw();
}

function aiPakaiForm(x) {
  const j = x.j || {};
  const r =
    x.ids && x.ids.length === 1
      ? D.find((d) => d.id === x.ids[0] && !String(d.id).startsWith("draft_"))
      : null;
  const isi = (p) => {
    if (j.catatan != null && $(p + "cat"))
      $(p + "cat").value = String(j.catatan).slice(0, 800);
    if (j.status && $(p + "st")) {
      $(p + "st").value = j.status;
      $(p + "st").onchange();
    }
    if (j.estimasi && $(p + "est"))
      $(p + "est").value = String(j.estimasi).slice(0, 60);
  };
  if (r) {
    openEdit(r);
    isi("e_");
  } else {
    showView("input");
    isi("i_");
  }
  toast("Usulan AI sudah diisi. Periksa dulu, lalu tekan Simpan.");
}
function aiTerapkan(x, btn) {
  const L = (x.j.massal || [])
    .map((e) => ({ e, r: D.find((d) => d.id === e.id) }))
    .filter((o) => o.r);
  if (!L.length) return toast("Klien tidak ditemukan lagi.");
  if (
    !confirm(
      `Ganti catatan ${L.length} klien dengan versi rapi?\n\n${L.map((o) => "- " + o.r.nama).join("\n")}\n\nCatatan lama akan tertimpa.`,
    )
  )
    return;
  busy(btn, async () => {
    let ok = 0,
      gagal = 0;
    for (const { e, r } of L) {
      try {
        const res = await api({
          action: "update",
          ...payload(r),
          catatan: e.catatan,
        });
        const i = D.findIndex((d) => d.id === r.id);
        if (i >= 0) D[i] = res.rec;
        ok++;
      } catch (err) {
        gagal++;
      }
    }
    saveToLocalCache();
    if (!gagal) {
      x.done = true;
      aiSave();
    }
    renderAll();
    aiDraw();
    toast(
      gagal
        ? `${ok} berhasil, ${gagal} gagal. Tekan lagi untuk mengulang.`
        : `${ok} catatan diperbarui`,
    );
  });
}
function aiBukaWa(x) {
  const r =
    x.ids && x.ids.length === 1 ? D.find((d) => d.id === x.ids[0]) : null;
  if (!r) return;
  let n = String(r.hp || "").replace(/\D/g, "");
  n = n.startsWith("0") ? "62" + n.slice(1) : n.startsWith("8") ? "62" + n : n;
  if (!n) return toast("Nomor HP belum ada.");
  if (
    !window.open(
      "https://wa.me/" + n + "?text=" + encodeURIComponent(x.t),
      "_blank",
    )
  )
    toast(
      "Browser memblokir pembukaan WhatsApp. Izinkan pop-up lalu coba lagi.",
    );
}

$("aiLog").onclick = (e) => {
  const b = e.target.closest("[data-ai]");
  if (!b) return;
  const x = aiLog[+b.dataset.i];
  if (!x) return;
  if (b.dataset.ai === "copy")
    (navigator.clipboard
      ? navigator.clipboard.writeText(x.t)
      : Promise.reject()
    ).then(
      () => {
        toast("Tersalin");
        const sv = b.innerHTML;
        b.innerHTML =
          '<svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>';
        setTimeout(() => {
          b.innerHTML = sv;
        }, 1200);
      },
      () => toast("Gagal menyalin. Tekan lama teksnya untuk menyalin manual."),
    );
  else if (b.dataset.ai === "pakai") aiPakaiForm(x);
    else if (b.dataset.ai === "massal") aiTerapkan(x, b);
  else if (b.dataset.ai === "aksi") aiJalankan(x, b);
  else if (b.dataset.ai === "wa") aiBukaWa(x);
  else if (b.dataset.ai === "peta") {
    const c = x.ids && x.ids.length === 1 ? D.find((d) => d.id === x.ids[0]) : null;
    if (c) openOnMap(c.id);
  } else if (b.dataset.ai === "detail") {
    const c = x.ids && x.ids.length === 1 ? D.find((d) => d.id === x.ids[0]) : null;
    if (c) {
      detailId = c.id;
      showView("detail");
    }
  }
};
$("aiChips").onclick = (e) => {
  const b = e.target.closest("[data-t]");
  if (!b) return;
  if (b.dataset.send) {
    if (!aiBusy && navigator.onLine) aiKirim(b.dataset.t);
    return;
  }
  $("aiIn").value = b.dataset.t;
  aiGrow();
  $("aiIn").focus();
};
$("aiSend").onclick = () => {
  const v = $("aiIn").value;
  if (!v.trim() || aiBusy || !navigator.onLine) return;
  $("aiIn").value = "";
  aiGrow();
  aiKirim(v);
};
$("aiIn").oninput = aiGrow;
$("aiIn").onkeydown = (e) => {
  if (
    e.key === "Enter" &&
    !e.shiftKey &&
    !/Mobi|Android/i.test(navigator.userAgent)
  ) {
    e.preventDefault();
    $("aiSend").click();
  }
};
$("aiClear").onclick = () => {
  if (
    !aiLog.length ||
    !confirm("Hapus seluruh percakapan AI di perangkat ini?")
  )
    return;
  aiLog = [];
  aiErr = "";
  aiSave();
  aiDraw();
};
$("aiPref").onclick = () => {
  const v = prompt(
    "Gaya & kebiasaanmu (opsional, maks 400 huruf).\nContoh: Pakai bahasa santai, sapa dengan 'Pak/Bu', tutup dengan 'Terima kasih'.\nKosongkan untuk menghapus.",
    aiPref(),
  );
  if (v === null) return;
  try { localStorage.setItem(AI_PREF, v.trim().slice(0, 400)); } catch (e) {}
  toast(v.trim() ? "Gaya tersimpan" : "Gaya dihapus");
};
$("aiReal").checked = aiRealOn();
$("aiReal").onchange = () => {
  try {
    localStorage.setItem(AI_REAL, $("aiReal").checked ? "1" : "0");
  } catch (e) {}
  toast(
    $("aiReal").checked
      ? "Nama asli klien akan ikut dikirim ke Google."
      : "Nama klien disamarkan jadi kode.",
  );
};
window.addEventListener("online", aiNet);
window.addEventListener("offline", aiNet);
// ===== TOP BAR MOBILE (Segarkan, Tema, Keluar, status sinkron) =====
(function initTopbar() {
  const pair = { tbSync: "syncBtn", tbDark: "darkBtn", tbOut: "logoutBtn" };
  Object.keys(pair).forEach((k) => {
    const b = $(k);
    if (b) b.onclick = () => $(pair[k]).click();
  });
  const src = $("syncBadge"),
    dst = $("tbBadge");
  if (!src || !dst) return;
  const copy = () => {
    dst.textContent = src.textContent;
    dst.className = (
      "tb-badge " + src.className.replace("sync-badge", "")
    ).trim();
  };
  copy();
  new MutationObserver(copy).observe(src, {
    childList: true,
    characterData: true,
    subtree: true,
    attributes: true,
  });
})();

// ===== FOTO CEPAT: stempel tanggal + lokasi lengkap, disimpan ke Galeri (tidak masuk aplikasi) =====
(function fotoCepat() {
  let job = null,
    file = null;
  const pad = (n) => String(n).padStart(2, "0");
  const namaFile = () => {
    const d = new Date();
    return `Foto_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.jpg`;
  };
  const bukaKamera = () => {
    job = cariLokasi(8000); // GPS dicari sambil kamera terbuka
    $("quickCam").click();
  };
  $("camBtn").onclick = bukaKamera;
  $("camAgain").onclick = () => {
    $("camModal").close();
    bukaKamera();
  };
  $("camClose").onclick = () => $("camModal").close();

  $("quickCam").onchange = async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) {
      job = null;
      return;
    }
    toast("Menambahkan stempel...");
    try {
      const st = await buatStempel({ nama: "" }, job);
      st.nama = ""; // tanpa nama klien: hanya tanggal, alamat, koordinat
      const data = await compress(f, st);
      file = dataToFile(data, namaFile());
      $("camImg").src = data; // gambar tetap tampil, bisa ditekan lama untuk simpan manual
      $("camHint").textContent = isIOS
        ? "Tekan Simpan ke Galeri, lalu pilih “Simpan Gambar” di menu yang muncul."
        : "Tekan Simpan ke Galeri. Foto akan masuk ke unduhan/galeri HP.";
      $("camModal").showModal();
      if (!st.koor) toast("Lokasi tidak didapat, foto hanya bertanggal.");
    } catch (err) {
      toast("Gagal: " + err.message);
    }
    job = null;
  };

  $("camSave").onclick = async () => {
    if (!file) return;
    if (isIOS) {
      // Tidak ada await sebelum share: izin ketukan masih berlaku
      if (await shareFiles([file])) $("camModal").close();
      return;
    }
    unduhFile(file);
    toast("Foto diunduh. Cek galeri atau folder Downloads.");
  };
})();

// ===== Sembunyikan dock bawah hanya saat keyboard HP benar-benar terbuka =====
(function keyboardDock(){
  const vv = window.visualViewport;
  const isField = el => !!el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)
    && !["checkbox","radio","button","file","submit"].includes(el.type);
  const tinggi = () => vv ? vv.height : window.innerHeight;
  let base = Math.max(tinggi(), window.innerHeight);

  const update = () => {
    const fokus = isField(document.activeElement);
    // Ukuran penuh layar hanya dicatat saat tidak ada input yang fokus
    if (!fokus) base = Math.max(tinggi(), window.innerHeight);
    const terbuka = fokus && (vv ? base - tinggi() > 120 : true);
    document.body.classList.toggle("kb-open", terbuka);
    document.documentElement.style.setProperty("--vvh", tinggi() + "px");
    if (terbuka && cur === "ai") window.scrollTo(0, 0);
  };

  document.addEventListener("focusin", () => setTimeout(update, 50));
  document.addEventListener("focusout", () => setTimeout(update, 80));
  if (vv) vv.addEventListener("resize", update);
  if (vv)
    vv.addEventListener("scroll", () => {
      if (cur === "ai" && document.body.classList.contains("kb-open"))
        window.scrollTo(0, 0);
    });
  window.addEventListener("orientationchange", () => setTimeout(() => {
    base = Math.max(tinggi(), window.innerHeight);
    update();
  }, 300));
})();

if(password){
  const v = sessionStorage.getItem("view");
  showApp();
  if(v && document.getElementById("v-"+v)){
    if(v==="detail"||v==="spkd") detailId = sessionStorage.getItem("did") || null;
    if(v==="spkd") spkdId = sessionStorage.getItem("sdid") || null;
    showView(v);
  }
}