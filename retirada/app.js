const API = "https://itaitinga-mtb-api.itaitingamtbrace.workers.dev";
const DB_NAME = "itaitinga-kit-pickup";
const DB_VERSION = 1;
let db;
let session = null;
let activeEvent = null;
let cachedData = null;
let availableEvents = [];
let syncing = false;
let selectedAthlete = null;
let photoBlob = null;

const $ = id => document.getElementById(id);
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

function openDb() {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains("events")) database.createObjectStore("events", {keyPath:"eventId"});
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function readEvent(eventId) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction("events","readonly");
    const req = tx.objectStore("events").get(eventId);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}
function saveEvent(data) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction("events","readwrite");
    tx.objectStore("events").put(data);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
function allEvents() {
  return new Promise((resolve,reject) => {
    const tx = db.transaction("events","readonly");
    const req = tx.objectStore("events").getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}
async function api(path,payload) {
  const response = await fetch(API + path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const json = await response.json().catch(() => ({}));
  if (!response.ok || !json.sucesso) {
    const error = new Error(json.mensagem || "Não foi possível concluir a operação.");
    error.status = response.status;
    throw error;
  }
  return json.dados || {};
}
function toast(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  setTimeout(() => $("toast").classList.remove("show"),2800);
}
function setNetwork() {
  const online = navigator.onLine;
  $("network").textContent = online ? "● Online" : "● Offline";
  $("network").className = "network " + (online ? "online" : "offline");
  $("syncButton").disabled = !online || !cachedData?.offlineAuth?.token || !(cachedData?.queue?.length);
}
function populateEventSelect(events, selected) {
  availableEvents = events || [];
  const select = $("eventSelect");
  select.innerHTML = availableEvents.map(event => `<option value="${esc(event.id || event.eventId)}">${esc(event.name || event.eventName || event.id || event.eventId)}</option>`).join("");
  select.hidden = availableEvents.length < 2;
  if (selected) select.value = selected;
}
function setWorkspaceVisible(show) {
  $("loginPanel").hidden = show;
  $("workspace").hidden = !show;
}
function sanitizeAthletes(rows) {
  return (Array.isArray(rows) ? rows : []).map(row => ({
    id:String(row.id), numeroInscricao:row.numeroInscricao || "", numeroPlaca:row.numeroPlaca || "",
    nome:row.nome || "", categoria:row.categoria || "", pagamento:row.pagamento || "",
    cortesia:Boolean(row.cortesia), retirado:Boolean(row.retirado),
    retiradoPor:row.retiradoPor || "", entreguePor:row.entreguePor || "", entregueEm:row.entregueEm || ""
  }));
}
function pendingFor(id) {
  return (cachedData?.queue || []).find(item => item.registrationId === String(id));
}
function render() {
  if (!cachedData) return;
  const athletes = cachedData.athletes || [];
  const queue = cachedData.queue || [];
  const delivered = athletes.filter(a => a.retirado || pendingFor(a.id)).length;
  $("totalCount").textContent = athletes.length.toLocaleString("pt-BR");
  $("deliveredCount").textContent = delivered.toLocaleString("pt-BR");
  $("pendingCount").textContent = Math.max(0,athletes.length-delivered).toLocaleString("pt-BR");
  const confirmed = athletes.filter(a => a.retirado).length;
  $("syncTitle").textContent = queue.length ? "Atenção: " + queue.length + " retirada(s) aguardando envio" : "Tudo atualizado";
  $("syncDescription").textContent = queue.length
    ? queue.length + " registro(s) e foto(s) ainda estão somente neste aparelho. " + confirmed + " retirada(s) já foram confirmadas no servidor. Não limpe os dados do app."
    : confirmed + " retirada(s) confirmadas no servidor. Nenhuma retirada aguardando sincronização.";
  $("syncButton").textContent = queue.length ? "SINCRONIZAR (" + queue.length + ")" : "SINCRONIZADO";
  $("syncButton").disabled = !navigator.onLine || !cachedData.offlineAuth?.token || !queue.length;
  $("eventName").textContent = cachedData.eventName || cachedData.eventId;
  $("operatorLabel").textContent = "Operador: " + (cachedData.operator?.name || cachedData.operator?.email || "não identificado");
  const expiry = Number(cachedData.offlineAuth?.expiresAt || 0);
  const authLabel = expiry
    ? (Date.now() < expiry ? " · Acesso offline até " + new Date(expiry).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})
      : " · AUTORIZAÇÃO OFFLINE EXPIRADA")
    : " · Acesso offline não preparado";
  $("lastSync").textContent = (cachedData.updatedAt ? "Lista atualizada: " + new Date(cachedData.updatedAt).toLocaleString("pt-BR") : "Lista ainda não sincronizada") + authLabel;
  const query = $("search").value.trim().toLocaleLowerCase("pt-BR");
  const filter = $("filter").value;
  const filtered = athletes.filter(a => {
    const queued = Boolean(pendingFor(a.id));
    const done = a.retirado || queued;
    const text = [a.nome,a.numeroInscricao,a.numeroPlaca,a.categoria].join(" ").toLocaleLowerCase("pt-BR");
    if (query && !text.includes(query)) return false;
    if (filter === "pendentes" && done) return false;
    if (filter === "retirados" && !done) return false;
    return true;
  });
  $("athleteList").innerHTML = filtered.map(a => {
    const queued = pendingFor(a.id);
    const done = a.retirado || queued;
    const status = queued ? "AGUARDANDO SINCRONIZAÇÃO" : a.retirado ? "KIT RETIRADO" : "AGUARDANDO RETIRADA";
    const tag = queued ? "queued" : a.retirado ? "delivered" : "";
    return `<article class="athlete"><div><h3>${esc(a.nome)}</h3><p>Inscrição #${esc(a.numeroInscricao)} · Placa ${esc(a.numeroPlaca || "—")}</p><p>${esc(a.categoria)} · ${a.cortesia ? "CORTESIA" : "PAGO"}</p><span class="tag ${tag}">${status}</span></div><button class="${done ? "secondary" : "primary"}" data-athlete="${esc(a.id)}" ${done ? "disabled" : ""}>${done ? "REGISTRADO" : "ENTREGAR KIT"}</button></article>`;
  }).join("") || '<div class="empty">Nenhum atleta encontrado com esse filtro.</div>';
  setNetwork();
}
async function cacheCurrentEvent(eventId,eventName,operator,rows) {
  const old = await readEvent(eventId);
  cachedData = {
    eventId,eventName,operator,
    athletes:sanitizeAthletes(rows),
    queue:old?.queue || [],
    offlineAuth:old?.offlineAuth || null,
    updatedAt:new Date().toISOString()
  };
  await saveEvent(cachedData);
  activeEvent = eventId;
  render();
}
function getDeviceId() {
  let id = localStorage.getItem("itaitinga-kit-pickup-device");
  if (!id) {
    id = crypto.randomUUID() + crypto.randomUUID();
    localStorage.setItem("itaitinga-kit-pickup-device",id);
  }
  return id;
}
async function prepareOfflineAuthorization(eventId) {
  if (!session || !navigator.onLine) throw new Error("Conecte-se à internet para preparar a autorização offline.");
  // Não substitui uma autorização que ainda protege retiradas pendentes:
  // os horários da fila pertencem à janela original de 24 horas.
  if (cachedData?.queue?.length && cachedData.offlineAuth?.token) return;
  const authorization = await api("/admin/kit-pickup-offline-auth",{
    token:session.token,evento:eventId,device_id:getDeviceId()
  });
  cachedData.offlineAuth = {
    token:authorization.token,deviceId:authorization.device_id,
    issuedAt:Number(authorization.issued_at)*1000,
    expiresAt:Number(authorization.expires_at)*1000
  };
  await saveEvent(cachedData);
}
function hasValidOfflineAuthorization() {
  return Boolean(cachedData?.offlineAuth?.token && Date.now() < Number(cachedData.offlineAuth.expiresAt || 0));
}
async function loadFromServer(eventId,eventName) {
  const result = await api("/admin/kit-pickups",{token:session.token,evento:eventId,action:"listar"});
  await cacheCurrentEvent(eventId,eventName,session.administrador,result.atletas || []);
  await prepareOfflineAuthorization(eventId);
  render();
  toast("Lista carregada. Autorização offline válida por 24 horas neste aparelho.");
}
async function showCached(eventId) {
  const data = await readEvent(eventId);
  if (!data) return false;
  cachedData = data;
  activeEvent = eventId;
  setWorkspaceVisible(true);
  render();
  return true;
}
async function refreshList() {
  if (!session || !activeEvent || !navigator.onLine) return;
  const event = session.administrador.eventos.find(e => e.id === activeEvent);
  await loadFromServer(activeEvent,event?.name || cachedData?.eventName || activeEvent);
}
async function openLogin() {
  $("loginPanel").hidden = false;
  $("workspace").hidden = true;
  $("email").focus();
}
async function syncQueue() {
  if (syncing || !navigator.onLine || !cachedData?.offlineAuth?.token || !cachedData?.queue?.length) return;
  syncing = true;
  const button = $("syncButton");
  button.disabled = true;
  button.textContent = "ENVIANDO...";
  const queue = [...cachedData.queue];
  let completed = 0;
  for (const item of queue) {
    try {
      const base64 = await blobToBase64(item.photo);
      try {
        await api("/admin/kit-pickups-offline-sync",{
          offline_token:cachedData.offlineAuth.token,
          device_id:cachedData.offlineAuth.deviceId,
          evento:activeEvent,action:"registrar",
          registration_id:item.registrationId,mime_type:"image/jpeg",file_base64:base64,
          picked_up_by_name:item.pickedUpByName,picked_up_at:item.createdAt
        });
      } catch (error) {
        if (error.status !== 409) throw error;
        // Se a resposta anterior se perdeu após o servidor gravar, confirmar pelo estado atual.
        const latest = await api("/admin/kit-pickups-offline-sync",{
          offline_token:cachedData.offlineAuth.token,device_id:cachedData.offlineAuth.deviceId,
          evento:activeEvent,action:"listar"
        });
        const already = (latest.atletas || []).some(a => String(a.id) === item.registrationId && a.retirado);
        if (!already) throw error;
      }
      cachedData.queue = cachedData.queue.filter(q => q.id !== item.id);
      const athlete = cachedData.athletes.find(a => a.id === item.registrationId);
      if (athlete) {
        athlete.retirado = true;
        athlete.retiradoPor = item.pickedUpByName;
        athlete.entreguePor = cachedData.operator?.name || cachedData.operator?.email || "Operador offline";
        athlete.entregueEm = item.createdAt;
      }
      await saveEvent(cachedData);
      completed++;
      render();
    } catch (error) {
      toast("Falha ao sincronizar. Os registros restantes continuam salvos neste aparelho. " + error.message);
      break;
    }
  }
  if (completed) toast(completed + " retirada(s) sincronizada(s) com sucesso.");
  try {
    if (!cachedData.queue.length && session) await refreshList();
  } catch (error) {
    toast("As retiradas foram enviadas, mas não foi possível atualizar a lista: " + error.message);
  } finally {
    syncing = false;
    render();
  }
}
function blobToBase64(blob) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(new Error("Não foi possível ler a foto salva."));
    reader.readAsDataURL(blob);
  });
}
async function compressPhoto(file) {
  if (!file || !file.type.startsWith("image/")) throw new Error("Selecione uma foto válida.");
  if (file.size > 15 * 1024 * 1024) throw new Error("A foto original deve ter até 15 MB.");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1,1600 / Math.max(bitmap.width,bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1,Math.round(bitmap.width*scale));
  canvas.height = Math.max(1,Math.round(bitmap.height*scale));
  canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);
  bitmap.close();
  const blob = await new Promise(resolve => canvas.toBlob(resolve,"image/jpeg",0.82));
  if (!blob || blob.size > 5*1024*1024) throw new Error("A foto não pôde ser reduzida para até 5 MB.");
  return blob;
}
function openPickup(athlete) {
  if (!hasValidOfflineAuthorization()) {
    toast("A autorização de 24 horas expirou. Conecte-se à internet e entre novamente para renovar o acesso.");
    return;
  }
  selectedAthlete = athlete;
  photoBlob = null;
  $("pickupAthleteName").textContent = athlete.nome;
  $("pickupAthleteMeta").textContent = "Inscrição #" + athlete.numeroInscricao + " · " + athlete.categoria;
  $("selfPickup").checked = true;
  $("otherNameWrap").hidden = true;
  $("otherName").value = "";
  $("photoInput").value = "";
  $("photoPreview").hidden = true;
  $("photoPreview").removeAttribute("src");
  $("pickupError").hidden = true;
  $("pickupDialog").showModal();
}
$("loginForm").addEventListener("submit",async event => {
  event.preventDefault();
  if (!navigator.onLine) { $("loginError").textContent = "Conecte-se à internet para validar o acesso e baixar a lista."; $("loginError").hidden = false; return; }
  const button = $("loginButton");
  button.disabled = true;
  button.textContent = "VALIDANDO ACESSO...";
  $("loginError").hidden = true;
  try {
    const data = await api("/admin/login",{email:$("email").value.trim(),senha:$("password").value});
    session = data;
    const events = data.administrador.eventos || [];
    if (!events.length) throw new Error("Este usuário não possui evento autorizado.");
    const cached = await allEvents();
    const previous = cached.find(e => events.some(a => a.id === e.eventId));
    const eventId = previous?.eventId || events[0].id;
    const selectedCache = cached.find(e => e.eventId === eventId);
    if (selectedCache?.queue?.length && selectedCache.operator?.id &&
        String(selectedCache.operator.id) !== String(data.administrador.id)) {
      throw new Error("Há retiradas offline feitas por outro usuário. Entre com a mesma conta que preparou a lista para sincronizar.");
    }
    populateEventSelect(events,eventId);
    const selectedEvent = events.find(e => e.id === eventId);
    await loadFromServer(eventId,selectedEvent.name);
    setWorkspaceVisible(true);
    $("password").value = "";
    $("loginPanel").hidden = true;
    if (cachedData?.queue?.length) {
      toast("Acesso renovado. Retomando a sincronização das retiradas pendentes.");
      syncQueue();
    }
  } catch (error) {
    $("loginError").textContent = error.message || "Falha no login.";
    $("loginError").hidden = false;
  } finally {
    button.disabled = false;
    button.textContent = "ENTRAR E CARREGAR LISTA";
  }
});
$("resumeOffline").addEventListener("click",async () => {
  const events = await allEvents();
  if (!events.length) return;
  const chosen = events.sort((a,b) => String(b.updatedAt||"").localeCompare(String(a.updatedAt||"")))[0];
  populateEventSelect(events.map(e => ({id:e.eventId,name:e.eventName})),chosen.eventId);
  await showCached(chosen.eventId);
  if (navigator.onLine && cachedData?.queue?.length) syncQueue();
});
$("refreshButton").addEventListener("click",async () => {
  try { await refreshList(); toast("Lista atualizada."); }
  catch(error) { toast(error.message); }
});
$("eventSelect").addEventListener("change",async () => {
  const next = $("eventSelect").value;
  if (cachedData?.queue?.length) {
    $("eventSelect").value = activeEvent;
    toast("Sincronize as retiradas pendentes antes de trocar de evento.");
    return;
  }
  const previous = activeEvent;
  const saved = await readEvent(next);
  if (saved?.queue?.length && session && saved.operator?.id &&
      String(saved.operator.id) !== String(session.administrador.id)) {
    $("eventSelect").value = previous || "";
    toast("Este evento possui retiradas feitas por outro usuário. Entre com a conta original para sincronizar.");
    return;
  }
  if (saved) {
    await showCached(next);
    if (session && navigator.onLine) {
      try { await refreshList(); } catch(error) { toast("Lista local aberta; atualização online falhou: " + error.message); }
    }
    return;
  }
  if (!session || !navigator.onLine) {
    $("eventSelect").value = previous || "";
    toast("Este evento ainda não foi baixado neste aparelho.");
    return;
  }
  try {
    const event = availableEvents.find(item => item.id === next);
    await loadFromServer(next,event?.name || next);
    setWorkspaceVisible(true);
  } catch(error) {
    $("eventSelect").value = previous || "";
    toast(error.message);
  }
});
$("syncButton").addEventListener("click",syncQueue);
$("loginAgain").addEventListener("click",() => {
  const pending = cachedData?.queue?.length || 0;
  if (pending && !confirm("Existem " + pending + " retirada(s) aguardando sincronização. Elas continuarão salvas neste aparelho. Deseja abrir o login para renovar o acesso e enviar os registros?")) return;
  openLogin();
});
$("search").addEventListener("input",render);
$("filter").addEventListener("change",render);
$("athleteList").addEventListener("click",event => {
  const button = event.target.closest("[data-athlete]");
  if (!button || !cachedData) return;
  const athlete = cachedData.athletes.find(a => a.id === button.dataset.athlete);
  if (athlete && !athlete.retirado && !pendingFor(athlete.id)) openPickup(athlete);
});
$("selfPickup").addEventListener("change",() => {
  $("otherNameWrap").hidden = $("selfPickup").checked;
  if ($("selfPickup").checked) $("otherName").value = "";
});
$("photoInput").addEventListener("change",async event => {
  $("pickupError").hidden = true;
  try {
    photoBlob = await compressPhoto(event.target.files?.[0]);
    $("photoPreview").src = URL.createObjectURL(photoBlob);
    $("photoPreview").hidden = false;
  } catch(error) {
    photoBlob = null;
    $("pickupError").textContent = error.message;
    $("pickupError").hidden = false;
  }
});
$("pickupForm").addEventListener("submit",async event => {
  event.preventDefault();
  if (!selectedAthlete) return;
  if (!hasValidOfflineAuthorization()) {
    $("pickupError").textContent = "A autorização offline de 24 horas expirou. A retirada não foi registrada. Conecte-se à internet e renove o acesso.";
    $("pickupError").hidden = false;
    return;
  }
  const pickedUpByName = $("selfPickup").checked ? selectedAthlete.nome : $("otherName").value.trim();
  if (!pickedUpByName) { $("pickupError").textContent = "Informe o nome de quem está retirando."; $("pickupError").hidden = false; return; }
  if (!photoBlob) { $("pickupError").textContent = "A foto é obrigatória, mesmo quando o aplicativo está offline."; $("pickupError").hidden = false; return; }
  const queue = cachedData.queue || [];
  if (queue.some(item => item.registrationId === selectedAthlete.id)) return;
  queue.push({
    id:crypto.randomUUID(),registrationId:selectedAthlete.id,pickedUpByName,
    photo:photoBlob,createdAt:new Date().toISOString()
  });
  cachedData.queue = queue;
  try {
    await saveEvent(cachedData);
    $("pickupDialog").close();
    render();
    toast(navigator.onLine && session ? "Retirada salva. Sincronize para enviar ao servidor." : "Retirada salva no aparelho. Será enviada quando houver internet.");
    if (navigator.onLine && session) syncQueue();
  } catch(error) {
    $("pickupError").textContent = "Não foi possível guardar a retirada no aparelho. Libere espaço e tente novamente.";
    $("pickupError").hidden = false;
  }
});
$("closeDialog").addEventListener("click",() => $("pickupDialog").close());
$("cancelPickup").addEventListener("click",() => $("pickupDialog").close());
$("clearCache").addEventListener("click",async () => {
  const savedEvents = await allEvents();
  const pending = savedEvents.reduce((total,event) => total + (event.queue?.length || 0),0);
  if (pending && !confirm("Há " + pending + " retirada(s) ainda não sincronizada(s), em todos os eventos salvos. Se limpar, as fotos e registros locais serão perdidos. Deseja continuar?")) return;
  if (!confirm("Limpar todas as listas, fotos e dados locais deste aparelho?")) return;
  const tx = db.transaction("events","readwrite");
  tx.objectStore("events").clear();
  tx.oncomplete = () => {
    cachedData = null; session = null; activeEvent = null; availableEvents = [];
    setWorkspaceVisible(false);
    $("eventSelect").replaceChildren();
    $("eventSelect").hidden = true;
    $("offlineResume").hidden = true;
    toast("Todos os dados locais foram removidos.");
  };
});

$("loginForm").addEventListener("input",() => $("loginError").hidden = true);
window.addEventListener("online",() => { setNetwork(); if (cachedData?.queue?.length) syncQueue(); });
window.addEventListener("offline",setNetwork);
window.addEventListener("beforeunload",event => {
  if (cachedData?.queue?.length) {
    event.preventDefault();
    event.returnValue = "";
  }
});
// Alguns navegadores não disparam o evento "online" em todas as retomadas.
// Enquanto o app estiver aberto, fazemos novas tentativas sem apagar a fila local.
setInterval(() => {
  if (!document.hidden && navigator.onLine && cachedData?.queue?.length) syncQueue();
},30000);
document.addEventListener("visibilitychange",() => { if (!document.hidden) { setNetwork(); render(); if (navigator.onLine && cachedData?.queue?.length) syncQueue(); } });

(async function init() {
  try {
    db = await openDb();
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
    const saved = await allEvents();
    $("offlineResume").hidden = saved.length === 0;
    if (saved.length) {
      const last = saved.sort((a,b) => String(b.updatedAt||"").localeCompare(String(a.updatedAt||"")))[0];
      $("offlineResume").querySelector("p").textContent = "Lista salva: " + (last.eventName || last.eventId) + ". " + (last.queue?.length || 0) + " retirada(s) aguardando envio.";
      populateEventSelect(saved.map(e => ({id:e.eventId,name:e.eventName})),last.eventId);
      if (!navigator.onLine) await showCached(last.eventId);
    }
    setNetwork();
    if (navigator.storage?.persist) {
      const alreadyPersistent = navigator.storage.persisted ? await navigator.storage.persisted().catch(() => false) : false;
      const granted = alreadyPersistent || await navigator.storage.persist().catch(() => false);
      if (!granted) toast("Atenção: o Android pode liberar espaço e apagar dados offline. Evite limpar os dados do navegador e mantenha espaço livre no aparelho.");
    }
  } catch(error) {
    $("loginError").textContent = "O armazenamento offline não pôde ser inicializado neste navegador.";
    $("loginError").hidden = false;
  }
})();