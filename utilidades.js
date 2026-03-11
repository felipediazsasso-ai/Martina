
let deferredInstallPrompt = null;

function registrarServiceWorker() {
  if (!("serviceWorker" in navigator)) return;

  window.addEventListener("load", async () => {
    try {
      await navigator.serviceWorker.register("./sw.js");
      console.log("✅ Service Worker registrado");
    } catch (error) {
      console.error("❌ Error registrando Service Worker:", error);
    }
  });
}



function prepararInstalacionPWA() {
  const installBtn = document.getElementById("install-pwa-btn");

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;

    if (installBtn) {
      installBtn.style.display = "block";
    }
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    if (installBtn) {
      installBtn.style.display = "none";
    }
    console.log("✅ PWA instalada");
  });
}

async function instalarPWA() {
  if (!deferredInstallPrompt) {
    alert("La instalación no está disponible todavía en este navegador. Prueba desde HTTPS o usa el menú del navegador.");
    return;
  }

  deferredInstallPrompt.prompt();
  const result = await deferredInstallPrompt.userChoice;
  console.log("Resultado instalación:", result?.outcome || "sin dato");
  deferredInstallPrompt = null;

  const installBtn = document.getElementById("install-pwa-btn");
  if (installBtn) {
    installBtn.style.display = "none";
  }
}






// --- 1. DATOS LOCALES ---
let ramos = JSON.parse(localStorage.getItem('mis_ramos')) || [];
let gridSchedule = JSON.parse(localStorage.getItem('horario_cuadricula')) || [
  {hora:'08:30', lun:'', mar:'', mie:'', jue:'', vie:''},
  {hora:'10:15', lun:'', mar:'', mie:'', jue:'', vie:''}
];
let miCalendario = JSON.parse(localStorage.getItem('mi_calendario_eventos')) || {};
let tareas = JSON.parse(localStorage.getItem('mis_tareas')) || [];
let currentMonth = new Date();
let ramoActualIndex = null;

// Link U (lo pusiste tú en WhatsApp)
const CONSULTA_AULAS_URL = "https://share.google/oKP2wLagpAWkfhDsm";

// --- HELPERS ---
function fmt2(n){
  const x = Number(n);
  return Number.isFinite(x) ? x.toFixed(2) : "0.00";
}
function safeParseJSON(text){
  try { return JSON.parse(text); } catch { return null; }
}
function pad2(n){ return String(n).padStart(2,'0'); }
function todayKey(){
  const d = new Date();
  return { y: d.getFullYear(), m: d.getMonth(), day: d.getDate() };
}
function dateKeyToDate(key){
  // key: "YYYY-M-D"
  const [y,m,d] = key.split('-').map(v => parseInt(v,10));
  return new Date(y, m, d);
}
function clamp(n, a, b){ return Math.min(b, Math.max(a, n)); }

// --- PALETA PASTEL PARA RAMOS (auto) ---
const PASTEL_COLORS = [
  "#a78bfa", // lila
  "#60a5fa", // azul
  "#34d399", // menta
  "#fb7185", // rosa
  "#fbbf24", // ámbar suave
  "#f472b6", // pink
  "#38bdf8", // celeste
  "#4ade80"  // verde
];
function pickDefaultRamoColor(){
  const used = new Set((ramos||[]).map(r => (r.color||"").toLowerCase()));
  for(const c of PASTEL_COLORS){
    if(!used.has(c.toLowerCase())) return c;
  }
  return PASTEL_COLORS[Math.floor(Math.random()*PASTEL_COLORS.length)];
}

// --- MIGRACIONES (para no romper datos viejos) ---
function normalizarRamos(){
  ramos = (ramos || []).map(r => {
    const obj = (r && typeof r === 'object') ? r : { nombre: String(r||'') };
    if(!obj.notas) obj.notas = [];
    if(!obj.controles) obj.controles = [];
    if(obj.targetPass === undefined) obj.targetPass = 4.0;
    if(obj.targetExim === undefined) obj.targetExim = 5.5;
    if(obj.pondControles === undefined) obj.pondControles = 0;

    // ✅ nuevo: color por ramo
    if(!obj.color) obj.color = pickDefaultRamoColor();

    // ✅ nuevo: info del ramo
    if(!obj.info || typeof obj.info !== 'object'){
      obj.info = { programa: "", drive: "" };
    } else {
      if(obj.info.programa === undefined) obj.info.programa = "";
      if(obj.info.drive === undefined) obj.info.drive = "";
    }

    // promedio puede venir como string
    if(obj.promedio === undefined) obj.promedio = "0.00";

    return obj;
  }).filter(r => (r.nombre||"").trim().length > 0);
}

function normalizarTareas(){
  tareas = (tareas || []).map(t => {
    if(t && typeof t === 'object'){
      if('titulo' in t) {
        return {
          titulo: String(t.titulo || ''),
          descripcion: String(t.descripcion || ''),
          completada: !!t.completada
        };
      }
      if('texto' in t){
        return {
          titulo: String(t.texto || ''),
          descripcion: '',
          completada: !!t.completada
        };
      }
    }
    return { titulo: String(t || ''), descripcion:'', completada:false };
  }).filter(t => t.titulo.trim().length > 0);
}

function normalizarCalendario(){
  // Formato viejo: {key: ["texto", "texto"]}
  // Formato nuevo: {key: [{title, type, ramoName, ramoColor}]}
  const nuevo = {};
  for(const key of Object.keys(miCalendario || {})){
    const arr = miCalendario[key];
    if(!Array.isArray(arr)) continue;

    nuevo[key] = arr.map(ev => {
      if(typeof ev === 'string'){
        // viejo -> nuevo
        const title = ev;
        const type = (title || "").toLowerCase().includes("certamen") ? "certamen" : "otro";
        return { title, type, ramoName:"", ramoColor:"" };
      }
      if(ev && typeof ev === 'object'){
        return {
          title: String(ev.title || ev.text || "Evento"),
          type: String(ev.type || "otro"),
          ramoName: String(ev.ramoName || ""),
          ramoColor: String(ev.ramoColor || "")
        };
      }
      return { title: "Evento", type:"otro", ramoName:"", ramoColor:"" };
    }).filter(x => (x.title||"").trim().length > 0);
  }
  miCalendario = nuevo;
}

// --- 2. INICIO ---
window.onload = () => {
  normalizarRamos();
  normalizarTareas();
  normalizarCalendario();

  showTab('ramos');
  renderRamos();
  renderTasks();
  actualizarPromedioGlobal();
  poblarSelectorRamosEventos();
  actualizarProximoCertamen();

  const savedAccent = localStorage.getItem('app_accent_color') || '#6366f1';
  document.documentElement.style.setProperty('--accent', savedAccent);

  const savedBg = localStorage.getItem('app_wallpaper');
  if(savedBg) aplicarFondoLocal(savedBg);

  const wallName = localStorage.getItem('app_wallpaper_name');
  if(wallName){
    const el = document.getElementById('wallpaper-filename');
    if(el) el.innerText = wallName;
  }

  const savedOpacity = Number(localStorage.getItem('app_overlay_opacity'));
  const op = Number.isFinite(savedOpacity) ? clamp(savedOpacity, 0, 100) : 85;
  const rng = document.getElementById('opacity-range');
  if(rng) rng.value = String(op);
  setOverlayOpacity(op);

  registrarServiceWorker();
  prepararInstalacionPWA();
};
// --- 3. NAVEGACIÓN ---
function showTab(tabName){
  ['ramos','tasks','agenda','profile'].forEach(s => {
    const div = document.getElementById('tab-' + s);
    const btn = document.getElementById('btn-' + s);
    if(div) div.style.display = (s === tabName) ? 'block' : 'none';
    if(btn) btn.classList.toggle('active', s === tabName);
  });
  if(tabName === 'agenda') showAgendaView('horario');
}

function showAgendaView(view){
  const vistas = ['horario','calendar','salas'];
  vistas.forEach(v => {
    const div = document.getElementById(v + '-container');
    const btn = document.getElementById('btn-' + v);
    if(div) div.style.display = (v === view) ? 'block' : 'none';
    if(btn) btn.classList.toggle('active', v === view);
  });
  if(view === 'calendar') renderMonth();
  if(view === 'horario') renderGridSchedule();
}

// --- 3.1 Tabs dentro del ramo ---
function showRamoView(view){
  const notas = document.getElementById('ramo-notas-view');
  const info = document.getElementById('ramo-info-view');
  const bNotas = document.getElementById('btn-ramo-notas');
  const bInfo = document.getElementById('btn-ramo-info');

  if(notas) notas.style.display = (view === 'notas') ? 'block' : 'none';
  if(info) info.style.display = (view === 'info') ? 'block' : 'none';
  if(bNotas) bNotas.classList.toggle('active', view === 'notas');
  if(bInfo) bInfo.classList.toggle('active', view === 'info');

  if(view === 'info') cargarInfoRamoUI();
}

// --- 4. RAMOS Y NOTAS ---
function renderRamos(){
  const lista = document.getElementById('subject-list');
  if(!lista) return;

  lista.innerHTML = ramos.map((r,i)=>{
    const prom = Number(r.promedio || 0);
    const estadoClass = prom >= 4.0 ? 'nota-aprobada' : 'nota-reprobada';

    return `
      <div class="subject-card ${estadoClass}" onclick="openDetail(${i})" style="border-left-color:${r.color};">
        <strong>${r.nombre}</strong>
        <span class="promedio-badge ${estadoClass}">${fmt2(prom)}</span>
      </div>
    `;
  }).join('') || '<p style="text-align:center; padding:20px;">Presiona + para agregar un ramo</p>';
}

function openDetail(i){
  ramoActualIndex = i;
  const r = ramos[i];

  document.getElementById('detail-title').innerText = r.nombre;
  document.getElementById('subject-detail').classList.add('active');

  // set color picker
  const cp = document.getElementById('ramo-color-picker');
  if(cp) cp.value = r.color || "#a78bfa";

  // default tab
  showRamoView('notas');

  calculate();
}

function calculate(){
  const r = ramos[ramoActualIndex];

  let sumaN = 0, pondN = 0;
  r.notas.forEach(n => { sumaN += (n.v * n.p); pondN += n.p; });

  let pC = r.controles.length ? r.controles.reduce((a,b)=>a+b,0)/r.controles.length : 0;

  let totalS = sumaN + (pC * (r.pondControles || 0));
  let totalP = pondN + (r.pondControles || 0);

  r.promedio = totalP > 0 ? (totalS / totalP).toFixed(2) : "0.00";

  document.getElementById('current-avg').innerText = r.promedio;
  document.getElementById('control-avg-display').innerText = fmt2(pC);
  document.getElementById('control-pond-display').innerText = r.pondControles;

  document.getElementById('label-pass').innerText = `PARA EL ${fmt2(r.targetPass)}`;
  document.getElementById('label-exim').innerText = `PARA EL ${fmt2(r.targetExim)}`;

  const falta = 100 - totalP;
  const calcNeed = (meta) => (falta > 0) ? ((meta * 100 - totalS) / falta).toFixed(2) : "OK";
  document.getElementById('needed-grade').innerText = calcNeed(r.targetPass);
  document.getElementById('needed-eximicion').innerText = calcNeed(r.targetExim);

  document.getElementById('notes-list').innerHTML = r.notas.map((n, idx) => `
    <div class="item-row">
      <span>C${idx+1}: ${fmt2(n.v)} (${n.p}%)</span>
      <button class="btn-close" onclick="delNota(${idx})">✕</button>
    </div>
  `).join('');

  document.getElementById('controls-list').innerHTML = r.controles.map((c, idx) => `
    <span class="badge-control" style="display:inline-flex; align-items:center; gap:8px; padding:8px 10px; border-radius:12px; border:1px solid #e2e8f0; background:#fff;">
      ${fmt2(c)}
      <button class="btn-close" onclick="delCtrl(${idx})">✕</button>
    </span>
  `).join('');

  save();
  renderRamos();
  actualizarPromedioGlobal();
  poblarSelectorRamosEventos();
  actualizarProximoCertamen();
}

function editTargetGrade(tipo){
  const r = ramos[ramoActualIndex];
  const base = (tipo === 'pass' ? r.targetPass : r.targetExim);
  const n = parseFloat(prompt("Nueva meta:", base));
  if(!isNaN(n)){
    if(tipo === 'pass') r.targetPass = n;
    else r.targetExim = n;
    calculate();
  }
}

function addNote(){
  const v = parseFloat(prompt("Nota:"));
  const p = parseInt(prompt("Ponderación %:"),10);
  if(!isNaN(v) && !isNaN(p)){
    ramos[ramoActualIndex].notas.push({v, p});
    calculate();
  }
}
function delNota(i){ ramos[ramoActualIndex].notas.splice(i,1); calculate(); }

function addControl(){
  const v = parseFloat(prompt("Nota Control:"));
  if(!isNaN(v)){
    ramos[ramoActualIndex].controles.push(v);
    calculate();
  }
}
function delCtrl(i){ ramos[ramoActualIndex].controles.splice(i,1); calculate(); }

function setControlPonderacion(){
  const v = parseInt(prompt("% peso controles:"),10);
  if(!isNaN(v)){
    ramos[ramoActualIndex].pondControles = v;
    calculate();
  }
}

// --- 4.1 Color del ramo ---
function setRamoColor(color){
  if(ramoActualIndex === null) return;
  ramos[ramoActualIndex].color = color;
  save();
  renderRamos();
  poblarSelectorRamosEventos();
  // no cambia eventos ya creados automáticamente (para no romper historial),
  // pero desde ahora nuevos eventos usarán este color.
}

// --- 4.2 Info del ramo ---
function cargarInfoRamoUI(){
  if(ramoActualIndex === null) return;
  const r = ramos[ramoActualIndex];
  const p = document.getElementById('info-programa');
  const d = document.getElementById('info-drive');
  if(p) p.value = r.info?.programa || "";
  if(d) d.value = r.info?.drive || "";
}

function guardarInfoRamo(){
  if(ramoActualIndex === null) return;
  const r = ramos[ramoActualIndex];
  const p = document.getElementById('info-programa');
  const d = document.getElementById('info-drive');
  r.info.programa = (p?.value || "").trim();
  r.info.drive = (d?.value || "").trim();
  save();
  alert("✅ Información guardada");
}

function abrirLinkInfo(tipo){
  if(ramoActualIndex === null) return;
  const r = ramos[ramoActualIndex];
  const url = (tipo === 'programa') ? (r.info?.programa || "") : (r.info?.drive || "");
  if(!url) { alert("No hay link guardado."); return; }
  window.open(url, "_blank", "noopener,noreferrer");
}

// --- 5. CALENDARIO ---
let selectedKey = null;

function poblarSelectorRamosEventos(){
  const sel = document.getElementById('ev-ramo');
  if(!sel) return;

  const current = sel.value || "";
  sel.innerHTML = `<option value="">Sin ramo</option>` + ramos.map((r,i)=>(
    `<option value="${i}">${r.nombre}</option>`
  )).join('');

  // mantener selección si existe
  if(current !== "" && Number.isFinite(Number(current))){
    sel.value = current;
  } else {
    sel.value = "";
  }
}

function renderMonth(){
  const grid = document.getElementById('month-days');
  const label = document.getElementById('month-name');
  if(!grid) return;
  grid.innerHTML = '';

  const y = currentMonth.getFullYear(), m = currentMonth.getMonth();
  const nombresMeses = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
  if(label) label.innerText = `${nombresMeses[m]} ${y}`.toUpperCase();

  const primerDia = new Date(y,m,1).getDay();
  const ultimoDia = new Date(y,m+1,0).getDate();

  for(let i=0;i<primerDia;i++) grid.innerHTML += '<div></div>';

  const today = todayKey();

  for(let d=1; d<=ultimoDia; d++){
    const key = `${y}-${m}-${d}`;
    const box = document.createElement('div');
    box.className = 'day-cell';
    box.style = "padding:10px; cursor:pointer; border-radius:12px;";

    // hoy
    if(y === today.y && m === today.m && d === today.day){
      box.classList.add('today');
    }

    // si hay eventos, marcar borde del color del primer evento con ramo
    const evs = miCalendario[key];
    if(Array.isArray(evs) && evs.length){
      let color = "";
      for(const ev of evs){
        if(ev && ev.ramoColor){
          color = ev.ramoColor;
          break;
        }
      }
      if(!color) color = "var(--accent)";
      box.style.border = `2px solid ${color}`;
    }

    box.innerText = d;
    box.onclick = () => {
      selectedKey = key;
      const lab = document.getElementById('selected-date-label');
      if(lab) lab.innerText = `${d}/${m+1}/${y}`;
      actualizarEv(key);
    };

    grid.appendChild(box);
  }

  // si ya había un día seleccionado, refrescar lista
  if(selectedKey){
    actualizarEv(selectedKey);
  }
}

function changeMonth(dir){
  currentMonth.setMonth(currentMonth.getMonth()+dir);
  renderMonth();
}

function actualizarEv(key){
  const lista = document.getElementById('day-events-list');
  if(!lista) return;

  if(!miCalendario[key]) miCalendario[key] = [];

  const evs = miCalendario[key];

  lista.innerHTML = evs.map((ev,i)=>{
    const color = ev.ramoColor || "var(--accent)";
    const pill = `
      <span style="
        font-size:0.7rem;
        font-weight:900;
        padding:4px 10px;
        border-radius:999px;
        border:1px solid ${color};
        color:${color};
        background: rgba(255,255,255,0.9);
      ">${(ev.type||"otro").toUpperCase()}</span>
    `;

    const ramoTag = ev.ramoName ? `
      <span style="
        font-size:0.7rem;
        font-weight:900;
        padding:4px 10px;
        border-radius:999px;
        background:${color};
        color:white;
      ">${ev.ramoName}</span>
    ` : '';

    return `
      <div style="display:flex; justify-content:space-between; gap:10px; align-items:center; padding:10px 0; border-bottom:1px solid #f1f5f9;">
        <div style="display:flex; flex-direction:column; gap:6px; min-width:0;">
          <div style="font-weight:900; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${ev.title}</div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            ${pill}
            ${ramoTag}
          </div>
        </div>
        <button class="btn-close" onclick="borrarEv('${key}',${i})">✕</button>
      </div>
    `;
  }).join('');

  poblarSelectorRamosEventos();
}

function addEvFromForm(){
  if(!selectedKey){
    alert("Selecciona un día en el calendario primero.");
    return;
  }
  const t = (document.getElementById('ev-title')?.value || "").trim();
  const type = (document.getElementById('ev-type')?.value || "otro").trim();
  const ramoIdxStr = (document.getElementById('ev-ramo')?.value || "").trim();

  if(!t){
    alert("Escribe el nombre del evento.");
    return;
  }

  let ramoName = "";
  let ramoColor = "";
  if(ramoIdxStr !== "" && Number.isFinite(Number(ramoIdxStr))){
    const idx = Number(ramoIdxStr);
    const r = ramos[idx];
    if(r){
      ramoName = r.nombre;
      ramoColor = r.color;
    }
  }

  if(!miCalendario[selectedKey]) miCalendario[selectedKey] = [];
  miCalendario[selectedKey].push({ title: t, type, ramoName, ramoColor });

  // limpiar input título
  const titleEl = document.getElementById('ev-title');
  if(titleEl) titleEl.value = "";

  save();
  renderMonth();
  actualizarEv(selectedKey);
  actualizarProximoCertamen();
}

function borrarEv(k, i){
  miCalendario[k].splice(i,1);
  if(!miCalendario[k].length) delete miCalendario[k];
  save();
  renderMonth();
  if(selectedKey === k) actualizarEv(k);
  actualizarProximoCertamen();
}

// --- 5.1 Próximo certamen arriba ---
function esCertamen(ev){
  if(!ev) return false;
  if((ev.type||"").toLowerCase() === "certamen") return true;
  return (ev.title||"").toLowerCase().includes("certamen");
}

function actualizarProximoCertamen(){
  const label = document.getElementById('mini-next');
  if(!label) return;

  const now = new Date();
  // normalizamos "hoy" a 00:00 para comparar días
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  let best = null; // {date, key, ev}

  for(const key of Object.keys(miCalendario || {})){
    const date = dateKeyToDate(key);
    if(date < today) continue;

    const evs = miCalendario[key];
    if(!Array.isArray(evs)) continue;

    for(const ev of evs){
      if(!esCertamen(ev)) continue;

      if(!best || date < best.date){
        best = { date, key, ev };
      }
    }
  }

  if(!best){
    label.innerText = "Sin próximos certámenes";
    return;
  }

  const diffMs = best.date.getTime() - today.getTime();
  const diffDays = Math.round(diffMs / (1000*60*60*24)); // exacto en días (sin horas)

  const when = (diffDays === 0) ? "hoy"
            : (diffDays === 1) ? "mañana"
            : `en ${diffDays} días`;

  const ramo = best.ev.ramoName ? ` • ${best.ev.ramoName}` : "";
  label.innerText = `Próximo certamen ${when}${ramo}`;
}

// --- 6. HORARIO ---
function renderGridSchedule(){
  const body = document.getElementById('dynamic-schedule-body');
  if(!body) return;

  body.innerHTML = gridSchedule.map((row,i)=>`
    <tr>
      <td onclick="editCell(${i},'hora')">${row.hora}</td>
      <td onclick="editCell(${i},'lun')">${row.lun}</td>
      <td onclick="editCell(${i},'mar')">${row.mar}</td>
      <td onclick="editCell(${i},'mie')">${row.mie}</td>
      <td onclick="editCell(${i},'jue')">${row.jue}</td>
      <td onclick="editCell(${i},'vie')">${row.vie}</td>
      <td><button class="btn-close" onclick="deleteRow(${i})">✕</button></td>
    </tr>
  `).join('');
}

function editCell(i,f){
  const v = prompt("Editar:", gridSchedule[i][f]);
  if(v !== null){
    gridSchedule[i][f] = v;
    save();
    renderGridSchedule();
  }
}

function addScheduleRow(){
  gridSchedule.push({hora:'00:00', lun:'', mar:'', mie:'', jue:'', vie:''});
  save();
  renderGridSchedule();
}
function deleteRow(i){
  gridSchedule.splice(i,1);
  save();
  renderGridSchedule();
}

// --- 7. TAREAS ---
function renderTasks(){
  const lista = document.getElementById('tasks-list');
  if(!lista) return;

  normalizarTareas();

  lista.innerHTML = tareas.map((t,i)=>`
    <div class="task-item ${t.completada ? 'task-done':''}">
      <div class="task-meta">
        <div class="task-title">${t.titulo}</div>
        ${t.descripcion ? `<div class="task-desc">${t.descripcion}</div>` : `<div class="task-desc" style="opacity:.5;">Sin descripción</div>`}
      </div>

      <div class="task-actions">
        <input class="task-check" type="checkbox" ${t.completada ? "checked":""} onclick="toggleTask(${i})" />
        <button class="btn-close" onclick="deleteTask(${i})">✕</button>
      </div>
    </div>
  `).join('');
}

function addTask(){
  const titleEl = document.getElementById('task-title');
  const descEl = document.getElementById('task-desc');
  if(!titleEl) return;

  const titulo = (titleEl.value || '').trim();
  const descripcion = (descEl?.value || '').trim();

  if(!titulo) return;

  tareas.push({ titulo, descripcion, completada:false });
  titleEl.value = '';
  if(descEl) descEl.value = '';

  save();
  renderTasks();
}

function deleteTask(i){
  tareas.splice(i,1);
  save();
  renderTasks();
}

function toggleTask(i){
  tareas[i].completada = !tareas[i].completada;
  save();
  renderTasks();
}

// --- 8. UTILIDADES / AJUSTES ---
function save(){
  localStorage.setItem('mis_ramos', JSON.stringify(ramos));
  localStorage.setItem('horario_cuadricula', JSON.stringify(gridSchedule));
  localStorage.setItem('mi_calendario_eventos', JSON.stringify(miCalendario));
  localStorage.setItem('mis_tareas', JSON.stringify(tareas));
}

function showAddSubject(){
  const n = prompt("Nombre del ramo:");
  if(n){
    const color = pickDefaultRamoColor();
    ramos.push({
      nombre:n,
      color,
      notas:[],
      controles:[],
      promedio:"0.00",
      targetPass:4,
      targetExim:5.5,
      pondControles:0,
      info:{ programa:"", drive:"" }
    });
    save();
    renderRamos();
    actualizarPromedioGlobal();
    poblarSelectorRamosEventos();
  }
}

function closeDetail(){
  document.getElementById('subject-detail').classList.remove('active');
}

function deleteCurrentSubject(){
  if(confirm("¿Borrar ramo?")){
    ramos.splice(ramoActualIndex,1);
    save();
    renderRamos();
    closeDetail();
    actualizarPromedioGlobal();
    poblarSelectorRamosEventos();
    actualizarProximoCertamen();
  }
}

function actualizarPromedioGlobal(){
  const sum = ramos.reduce((a,b)=> a + Number(b.promedio || 0), 0);
  const avg = ramos.length ? (sum / ramos.length).toFixed(2) : "0.00";
  const el = document.getElementById('global-avg');
  if(el) el.innerText = avg;
}

function aplicarFondoLocal(url){
  const el = document.getElementById('app-wallpaper');
  if(el) el.style.backgroundImage = `url('${url}')`;
}

function changeAppColor(c){
  document.documentElement.style.setProperty('--accent', c);
  localStorage.setItem('app_accent_color', c);
}

function cargarFondoDesdeArchivo(event){
  const file = event.target.files && event.target.files[0];
  if(!file) return;

  const nameEl = document.getElementById('wallpaper-filename');
  if(nameEl) nameEl.innerText = file.name;
  localStorage.setItem('app_wallpaper_name', file.name);

  const reader = new FileReader();
  reader.onload = (ev) => {
    const dataUrl = ev.target.result;
    localStorage.setItem('app_wallpaper', dataUrl);
    aplicarFondoLocal(dataUrl);
  };
  reader.readAsDataURL(file);
}

// ✅ Opacidad overlay
function setOverlayOpacity(percent){
  const p = clamp(Number(percent), 0, 100);
  const el = document.getElementById('app-overlay');
  const lab = document.getElementById('opacity-label');
  if(lab) lab.innerText = `${p}%`;

  // Convertimos a alpha (0.00 a 1.00)
  const alpha = p / 100;

  // base rgb de fondo
  if(el) el.style.background = `rgba(241,245,249,${alpha.toFixed(2)})`;

  localStorage.setItem('app_overlay_opacity', String(p));
}

// --- Respaldo ---
function descargarDatos(){
  const backup = {
    version: 2,
    exportedAt: new Date().toISOString(),
    data: { ramos, gridSchedule, miCalendario, tareas },
    settings: {
      accent: localStorage.getItem('app_accent_color') || null,
      wallpaper: localStorage.getItem('app_wallpaper') || null,
      wallpaperName: localStorage.getItem('app_wallpaper_name') || null,
      overlayOpacity: localStorage.getItem('app_overlay_opacity') || null
    }
  };

  const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = "respaldo_estudia.json";
  a.click();
}

function importarDatosDesdeArchivo(event){
  const file = event.target.files && event.target.files[0];
  if(!file) return;

  const nameEl = document.getElementById('backup-filename');
  if(nameEl) nameEl.innerText = file.name;

  const reader = new FileReader();
  reader.onload = (ev) => {
    const raw = ev.target.result;
    const parsed = safeParseJSON(raw);

    if(!parsed){
      alert("El archivo no es un JSON válido.");
      return;
    }

    let data = null;
    let settings = null;

    if(parsed && parsed.data && typeof parsed.data === 'object'){
      data = parsed.data;
      settings = parsed.settings || null;
    } else {
      data = parsed;
      settings = null;
    }

    const newRamos = Array.isArray(data.ramos) ? data.ramos : null;
    const newGrid = Array.isArray(data.gridSchedule) ? data.gridSchedule : null;
    const newCal = (data.miCalendario && typeof data.miCalendario === 'object') ? data.miCalendario : null;
    const newTasks = Array.isArray(data.tareas) ? data.tareas : null;

    if(!newRamos || !newGrid || !newCal || !newTasks){
      alert("El respaldo no tiene el formato esperado.");
      return;
    }

    ramos = newRamos;
    gridSchedule = newGrid;
    miCalendario = newCal;
    tareas = newTasks;

    normalizarRamos();
    normalizarTareas();
    normalizarCalendario();
    save();

    if(settings){
      if(settings.accent){
        localStorage.setItem('app_accent_color', settings.accent);
        document.documentElement.style.setProperty('--accent', settings.accent);
      }
      if(settings.wallpaper){
        localStorage.setItem('app_wallpaper', settings.wallpaper);
        aplicarFondoLocal(settings.wallpaper);
      }
      if(settings.wallpaperName){
        localStorage.setItem('app_wallpaper_name', settings.wallpaperName);
        const wn = document.getElementById('wallpaper-filename');
        if(wn) wn.innerText = settings.wallpaperName;
      }
      if(settings.overlayOpacity){
        localStorage.setItem('app_overlay_opacity', settings.overlayOpacity);
        const rng = document.getElementById('opacity-range');
        const op = clamp(Number(settings.overlayOpacity), 0, 100);
        if(rng) rng.value = String(op);
        setOverlayOpacity(op);
      }
    }

    renderRamos();
    renderTasks();
    actualizarPromedioGlobal();
    poblarSelectorRamosEventos();
    actualizarProximoCertamen();

    if(document.getElementById('month-days')) renderMonth();
    renderGridSchedule();

    alert("✅ Respaldo importado. Todo fue restaurado.");
  };

  reader.readAsText(file);
}

// --- Salas U / Web U ---
function abrirConsultaAulas(){
  // Abrir en una ventana nueva (lo más confiable).
  window.open(CONSULTA_AULAS_URL, "_blank", "noopener,noreferrer");
}
