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
  if ($("enableBiometric")) {
    $("enableBiometric").textContent = cachedData.biometric?.credentialId
      ? "BIOMETRIA CONFIGURADA · RECADASTRAR"
      : "ATIVAR DESBLOQUEIO POR BIOMETRIA";
  }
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
function randomBytes(length=32) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}
function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
function fromBase64url(value) {
  const normalized = value.replace(/-/g,"+").replace(/_/g,"/");
  const binary = atob(normalized + "=".repeat((4-normalized.length%4)%4));
  return Uint8Array.from(binary,char=>char.charCodeAt(0));
}
async function enableBiometric() {
  if (!window.PublicKeyCredential || !navigator.credentials?.create || !window.isSecureContext) {
    throw new Error("Este navegador não oferece autenticação biométrica compatível. Use a senha normalmente.");
  }
  if (PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable &&
      !(await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())) {
    throw new Error("Este aparelho não disponibiliza biometria ou bloqueio seguro compatível.");
  }
  const challenge = randomBytes();
  const userId = randomBytes(16);
  const credential = await navigator.credentials.create({
    publicKey:{
      challenge,
      rp:{name:"Itaitinga MTB Race - Retirada de Kits",id:location.hostname},
      user:{id:userId,name:cachedData.operator?.email || "operador",displayName:cachedData.operator?.name || "Operador"},
      pubKeyCredParams:[{type:"public-key",alg:-7},{type:"public-key",alg:-257}],
      authenticatorSelection:{
        authenticatorAttachment:"platform",
        residentKey:"discouraged",
        userVerification:"required"
      },
      timeout:60000,
      attestation:"none"
    }
  });
  if (!credential) throw new Error("Não foi possível cadastrar a biometria neste aparelho.");
  cachedData.biometric = {
    credentialId:base64url(new Uint8Array(credential.rawId)),
    rpId:location.hostname,
    createdAt:new Date().toISOString()
  };
  await saveEvent(cachedData);
  toast("Desbloqueio biométrico ativado neste aparelho.");
  render();
}
async function verifyBiometric(data) {
  if (!data?.biometric?.credentialId) return true;
  if (!navigator.credentials?.get || !window.isSecureContext) throw new Error("A autenticação biométrica não está disponível neste navegador.");
  const challenge = randomBytes();
  const assertion = await navigator.credentials.get({
    publicKey:{
      challenge,
      rpId:data.biometric.rpId || location.hostname,
      allowCredentials:[{type:"public-key",id:fromBase64url(data.biometric.credentialId)}],
      userVerification:"required",
      timeout:60000
    }
  });
  if (!assertion) throw new Error("A autenticação biométrica não foi concluída.");
  const clientData = JSON.parse(new TextDecoder().decode(assertion.response.clientDataJSON));
  if (clientData.type !== "webauthn.get" ||
      clientData.challenge !== base64url(challenge) ||
      clientData.origin !== location.origin) {
    throw new Error("Não foi possível validar a autenticação deste aparelho.");
  }
  const authData = new Uint8Array(assertion.response.authenticatorData);
  const expectedRpHash = new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(data.biometric.rpId || location.hostname)));
  const actualRpHash = authData.slice(0,32);
  const sameRp = expectedRpHash.every((byte,index)=>byte===actualRpHash[index]);
  const flags = authData[32] || 0;
  const userPresent = Boolean(flags & 0x01);
  const userVerified = Boolean(flags & 0x04);
  const sameCredential = base64url(new Uint8Array(assertion.rawId)) === data.biometric.credentialId;
  if (!sameRp || !userPresent || !userVerified || !sameCredential) {
    throw new Error("O aparelho não confirmou a biometria. Tente novamente ou entre com sua senha quando houver internet.");
  }
  return true;
}
async function openSavedEventWithBiometric(eventId) {
  const data = await readEvent(eventId);
  if (!data) throw new Error("Não há lista salva neste aparelho.");
  await verifyBiometric(data);
  await showCached(eventId);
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
  const queue = [...cachedData.queue];
  let completed = 0;
  let stage = "iniciar sincronização";
  try {
    for (const item of queue) {
      try {
        stage = "ler a foto salva no iPhone";
        button.textContent = "PREPARANDO FOTO...";
        const base64 = await blobToBase64(item.photo);
        stage = "enviar a foto e os dados ao servidor";
        button.textContent = "ENVIANDO FOTO...";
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
          stage = "confirmar se o servidor já recebeu a retirada";
          button.textContent = "CONFIRMANDO...";
          const latest = await api("/admin/kit-pickups-offline-sync",{
            offline_token:cachedData.offlineAuth.token,device_id:cachedData.offlineAuth.deviceId,
            evento:activeEvent,action:"listar"
          });
          const already = (latest.atletas || []).some(a => String(a.id) === item.registrationId && a.retirado);
          if (!already) throw error;
        }
        stage = "salvar a confirmação no aparelho";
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
        const detail = [error.name,error.message].filter(Boolean).join(": ");
        toast("Falha ao " + stage + ". " + (detail || "Erro sem detalhes.") + " As retiradas restantes continuam salvas neste aparelho.");
        break;
      }
    }
    if (completed) toast(completed + " retirada(s) sincronizada(s) com sucesso.");
    try {
      if (!cachedData.queue.length && session) await refreshList();
    } catch (error) {
      toast("Retiradas enviadas, mas a atualização da lista falhou: " + (error.message || error.name));
    }
  } finally {
    syncing = false;
    render();
  }
}
function bytesToBase64(bytes) {
  if (!bytes?.length) throw new Error("O arquivo de foto está vazio.");
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)));
  }
  return btoa(binary);
}
async function photoToStoredBytes(blob) {
  if (!blob) throw new Error("A foto não foi encontrada antes de salvar.");
  try {
    const buffer = await blob.arrayBuffer();
    if (!buffer.byteLength) throw new Error("A foto capturada está vazia.");
    return buffer;
  } catch (arrayBufferError) {
    if (typeof FileReader !== "function") throw arrayBufferError;
    const dataUrl = await new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(reader.error || new Error("Não foi possível ler a foto capturada."));
      try { reader.readAsDataURL(blob); } catch (error) { reject(error); }
    });
    const encoded = dataUrl.includes(",") ? dataUrl.split(",")[1] : "";
    if (!encoded) throw new Error("A foto capturada não contém dados.");
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
  }
}
async function blobToBase64(photo) {
  if (!photo) throw new Error("A foto não foi encontrada no armazenamento offline.");
  // Novas retiradas guardam ArrayBuffer no IndexedDB. Isso evita o problema
  // do Safari/iOS com Blobs persistidos que deixam de abrir após reiniciar o PWA.
  if (photo instanceof ArrayBuffer) return bytesToBase64(new Uint8Array(photo));
  if (ArrayBuffer.isView(photo)) return bytesToBase64(new Uint8Array(photo.buffer,photo.byteOffset,photo.byteLength));
  // Compatibilidade com retiradas antigas que ainda têm Blob armazenado.
  if (typeof photo.arrayBuffer === "function") {
    try { return bytesToBase64(new Uint8Array(await photo.arrayBuffer())); }
    catch (arrayBufferError) {
      if (typeof FileReader !== "function") {
        throw new Error("O iPhone não conseguiu abrir a foto antiga: " + (arrayBufferError.message || "falha ao ler os dados."));
      }
    }
  }
  if (typeof FileReader !== "function") throw new Error("Este iPhone não oferece leitura compatível para a foto antiga.");
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const base64 = result.includes(",") ? result.split(",")[1] : "";
      if (!base64) reject(new Error("A foto salva não contém dados."));
      else resolve(base64);
    };
    reader.onerror = () => reject(new Error("O iPhone não conseguiu ler a foto antiga" +
      (reader.error?.message ? ": " + reader.error.message : ".")));
    try { reader.readAsDataURL(photo); }
    catch (error) { reject(new Error("Falha ao abrir a foto antiga: " + (error.message || error.name))); }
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
$("biometricUnlock").addEventListener("click",async () => {
  const saved = await allEvents();
  if (!saved.length) return;
  const last = saved.sort((a,b) => String(b.updatedAt||"").localeCompare(String(a.updatedAt||"")))[0];
  const button = $("biometricUnlock");
  button.disabled = true;
  try {
    await openSavedEventWithBiometric(last.eventId);
    if (navigator.onLine && cachedData?.queue?.length) syncQueue();
  } catch(error) {
    toast(error.message || "Biometria não confirmada.");
  } finally { button.disabled = false; }
});
$("resumeOffline").addEventListener("click",async () => {
  const events = await allEvents();
  if (!events.length) return;
  const chosen = events.sort((a,b) => String(b.updatedAt||"").localeCompare(String(a.updatedAt||"")))[0];
  populateEventSelect(events.map(e => ({id:e.eventId,name:e.eventName})),chosen.eventId);
  try {
    await openSavedEventWithBiometric(chosen.eventId);
    if (navigator.onLine && cachedData?.queue?.length) syncQueue();
  } catch(error) {
    toast(error.message || "Não foi possível desbloquear a lista salva.");
  }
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
$("enableBiometric").addEventListener("click",async () => {
  const button = $("enableBiometric");
  button.disabled = true;
  try { await enableBiometric(); }
  catch(error) { toast(error.message || "Não foi possível ativar a biometria."); }
  finally { button.disabled = false; }
});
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
  let storedPhoto;
  try {
    storedPhoto = await photoToStoredBytes(photoBlob);
  } catch (error) {
    $("pickupError").textContent = "Não foi possível preparar a foto para armazenamento offline: " + (error.message || error.name);
    $("pickupError").hidden = false;
    return;
  }
  queue.push({
    id:crypto.randomUUID(),registrationId:selectedAthlete.id,pickedUpByName,
    photo:storedPhoto,createdAt:new Date().toISOString()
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
      if (last.biometric?.credentialId) {
        $("offlineResume").hidden = false;
        $("offlineResume").querySelector("p").textContent = "Lista salva: " + (last.eventName || last.eventId) + ". " + (last.queue?.length || 0) + " retirada(s) aguardando envio.";
        $("biometricUnlock").hidden = false;
        $("resumeOffline").hidden = true;
      }
      if (!navigator.onLine) {
        if (last.biometric?.credentialId) {
          $("offlineResume").hidden = false;
          $("offlineResume").querySelector("p").textContent = "Lista salva: " + (last.eventName || last.eventId) + ". Desbloqueie com a biometria para continuar offline.";
          $("biometricUnlock").hidden = false;
          $("resumeOffline").hidden = true;
        } else {
          await showCached(last.eventId);
        }
      }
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