/* =====================================================
   RETIRADA DE KITS — ITAITINGA MTB RACE
   Lista somente atletas pagos ou cortesia.
   Cada atleta da dupla possui controle individual.
   ===================================================== */
let kitPickupRows_ = [];
let kitPickupSelected_ = null;
let kitPickupPhotoBlob_ = null;
let kitPickupPreviewUrl_ = null;
let kitPickupCameraStream_ = null;

const KIT_PICKUP_API_ = "https://itaitinga-mtb-api.itaitingamtbrace.workers.dev";

function kitPickupEsc_(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[ch]));
}

function kitPickupSession_() {
  try {
    return typeof getSession === "function" ? getSession() : null;
  } catch (_) { return null; }
}

async function kitPickupRequest_(path, payload) {
  const response = await fetch(KIT_PICKUP_API_ + path, {
    method:"POST",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify(payload)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.sucesso) {
    throw new Error(result.mensagem || "Não foi possível concluir a operação.");
  }
  return result.dados || {};
}

function kitPickupToast_(tipo, titulo, mensagem) {
  if (typeof notificar === "function") notificar(tipo, titulo, mensagem);
  else window.alert(titulo + "\n" + mensagem);
}

function kitPickupDate_(value) {
  if (!value) return "—";
  const date = new Date(String(value).replace(" ", "T") + (String(value).includes("Z") ? "" : "Z"));
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString("pt-BR");
}

async function carregarRetiradaKits() {
  const session = kitPickupSession_();
  const tbody = document.getElementById("kitPickupsRows");
  if (!session?.token || !tbody) return;
  tbody.innerHTML = '<tr><td colspan="8" class="table-empty">Carregando atletas confirmados...</td></tr>';
  try {
    const data = await kitPickupRequest_("/admin/kit-pickups", {
      token:session.token, evento:EVENTO_ATUAL, action:"listar"
    });
    kitPickupRows_ = Array.isArray(data.atletas) ? data.atletas : [];
    const summary = data.resumo || {};
    document.getElementById("kitTotal").textContent = Number(summary.total || 0).toLocaleString("pt-BR");
    document.getElementById("kitDelivered").textContent = Number(summary.retirados || 0).toLocaleString("pt-BR");
    document.getElementById("kitPending").textContent = Number(summary.pendentes || 0).toLocaleString("pt-BR");
    const category = document.getElementById("kitCategoryFilter");
    const previous = category.value || "todas";
    const categories = [...new Set(kitPickupRows_.map(x => String(x.categoria || "").trim()).filter(Boolean))]
      .sort((a,b) => a.localeCompare(b,"pt-BR",{sensitivity:"base"}));
    category.replaceChildren(new Option("Todas as categorias","todas"));
    categories.forEach(name => category.add(new Option(name,name)));
    category.value = categories.includes(previous) ? previous : "todas";
    renderizarRetiradaKits_();
  } catch (error) {
    tbody.innerHTML = '<tr><td colspan="8" class="table-empty">Não foi possível carregar os atletas.</td></tr>';
    kitPickupToast_("error","ERRO AO CARREGAR RETIRADAS",error.message || "Tente novamente.");
  }
}

function renderizarRetiradaKits_() {
  const tbody = document.getElementById("kitPickupsRows");
  if (!tbody) return;
  const q = String(document.getElementById("kitSearch")?.value || "").trim().toLowerCase();
  const status = document.getElementById("kitStatusFilter")?.value || "todos";
  const category = document.getElementById("kitCategoryFilter")?.value || "todas";
  const rows = kitPickupRows_.filter(item => {
    const haystack = [item.nome,item.cpf,item.numeroInscricao,item.numeroPlaca,item.categoria].join(" ").toLowerCase();
    if (q && !haystack.includes(q)) return false;
    if (category !== "todas" && item.categoria !== category) return false;
    if (status === "pendentes" && item.retirado) return false;
    if (status === "retirados" && !item.retirado) return false;
    return true;
  });
  tbody.innerHTML = rows.map(item => `
    <tr>
      <td><b>#${kitPickupEsc_(item.numeroInscricao || "—")}</b></td>
      <td>${kitPickupEsc_(item.numeroPlaca || "—")}</td>
      <td><b>${kitPickupEsc_(item.nome)}</b>${item.cortesia ? ' <span class="pill">CORTESIA</span>' : ""}</td>
      <td>${kitPickupEsc_(item.cpf || "—")}</td>
      <td>${kitPickupEsc_(item.categoria || "—")}</td>
      <td><span class="pill ${item.cortesia ? "" : "status-paid"}">${item.cortesia ? "CORTESIA" : "PAGO"}</span></td>
      <td><span class="pill ${item.retirado ? "status-paid" : "status-pending"}">${item.retirado ? "KIT RETIRADO" : "PENDENTE"}</span></td>
      <td><button type="button" class="action" data-kit-pickup="${kitPickupEsc_(item.id)}">${item.retirado ? "VER REGISTRO" : "REGISTRAR RETIRADA"}</button></td>
    </tr>`).join("") || '<tr><td colspan="8" class="table-empty">Nenhum atleta corresponde aos filtros.</td></tr>';
}

function limparKitPickupPreview_() {
  if (kitPickupPreviewUrl_) URL.revokeObjectURL(kitPickupPreviewUrl_);
  kitPickupPreviewUrl_ = null;
  kitPickupPhotoBlob_ = null;
  const preview = document.getElementById("kitPickupPreview");
  if (preview) { preview.removeAttribute("src"); preview.hidden = true; }
  const input = document.getElementById("kitPickupPhoto");
  if (input) input.value = "";
}

function abrirModalRetiradaKit_(item) {
  kitPickupSelected_ = item;
  limparKitPickupPreview_();
  const modal = document.getElementById("kitPickupModal");
  kitPickupStopCamera_();
  const self = document.getElementById("kitPickupSelf");
  if (self) self.checked = true;
  document.getElementById("kitPickupOtherWrap").hidden = true;
  document.getElementById("kitPickupOtherName").value = "";
  const capture = document.getElementById("kitPickupCaptureArea");
  const existing = document.getElementById("kitPickupExisting");
  const confirm = document.getElementById("confirmKitPickup");
  document.getElementById("kitPickupModalTitle").textContent = item.retirado ? "Comprovante de retirada" : "Registrar retirada";
  document.getElementById("kitPickupAthlete").innerHTML = `
    <b>${kitPickupEsc_(item.nome)}</b>
    <div style="color:var(--muted);font-size:13px;margin-top:5px;">Inscrição #${kitPickupEsc_(item.numeroInscricao)} · ${kitPickupEsc_(item.categoria)}</div>
    <div style="color:var(--muted);font-size:13px;">CPF: ${kitPickupEsc_(item.cpf || "—")}</div>`;
  document.getElementById("kitPickupError").hidden = true;
  capture.hidden = Boolean(item.retirado);
  existing.hidden = !item.retirado;
  confirm.hidden = Boolean(item.retirado);
  if (item.retirado) {
    existing.innerHTML = `
      <div style="display:grid;gap:8px;margin-top:8px;">
        <b>Retirada registrada</b>
        <span>Atleta/retirante: ${kitPickupEsc_(item.retiradoPor || item.nome || "—")}</span>
        <span>Registrado por: ${kitPickupEsc_(item.entreguePor || "—")}</span>
        <span>Data e horário: ${kitPickupEsc_(kitPickupDate_(item.entregueEm))}</span>
        <div id="kitPickupPhotoLoading" role="status" aria-live="polite" style="display:flex;align-items:center;justify-content:center;gap:10px;min-height:110px;padding:18px;border:1px solid var(--line);border-radius:12px;background:#f8fafb;color:var(--muted);font-size:13px;font-weight:700;">
          <span class="kit-pickup-spinner" aria-hidden="true"></span>
          <span>Carregando foto da retirada...</span>
        </div>
        <img id="kitPickupExistingPhoto" alt="Foto de quem recebeu o kit" hidden style="max-width:100%;max-height:420px;object-fit:contain;border-radius:12px;background:#f4f4f4;">
      </div>`;
    carregarFotoRetiradaKit_(item);
  } else {
    existing.replaceChildren();
    confirm.textContent = "CONFIRMAR RETIRADA";
  }
  modal.hidden = false;
  document.body.classList.add("modal-open");
}

async function carregarFotoRetiradaKit_(item) {
  const session = kitPickupSession_();
  const image = document.getElementById("kitPickupExistingPhoto");
  const loading = document.getElementById("kitPickupPhotoLoading");
  if (!image || !loading) return;

  image.hidden = true;
  image.removeAttribute("src");
  loading.hidden = false;
  loading.innerHTML = '<span class="kit-pickup-spinner" aria-hidden="true"></span><span>Carregando foto da retirada...</span>';

  try {
    const data = await kitPickupRequest_("/admin/kit-pickup-photo", {
      token:session.token,evento:EVENTO_ATUAL,registration_id:item.id
    });

    // Evita atualizar um modal que já foi fechado ou reutilizado para outro atleta.
    if (document.getElementById("kitPickupExistingPhoto") !== image) return;

    image.onload = () => {
      image.hidden = false;
      loading.hidden = true;
    };
    image.onerror = () => {
      image.hidden = true;
      loading.hidden = false;
      loading.textContent = "Não foi possível exibir a foto da retirada.";
    };
    image.src = "data:" + data.mimeType + ";base64," + data.base64;
  } catch (error) {
    if (document.getElementById("kitPickupExistingPhoto") !== image) return;
    image.hidden = true;
    loading.hidden = false;
    loading.textContent = "Não foi possível carregar a foto: " + (error.message || "erro inesperado");
  }
}

function fecharModalRetiradaKit_() {
  kitPickupStopCamera_();
  const modal = document.getElementById("kitPickupModal");
  if (modal) modal.hidden = true;
  document.body.classList.remove("modal-open");
  kitPickupSelected_ = null;
  limparKitPickupPreview_();
}

function kitPickupStopCamera_() {
  if (kitPickupCameraStream_) kitPickupCameraStream_.getTracks().forEach(track => track.stop());
  kitPickupCameraStream_ = null;
  const video = document.getElementById("kitPickupVideo");
  if (video) video.srcObject = null;
  const area = document.getElementById("kitPickupCameraArea");
  if (area) area.hidden = true;
}

async function kitPickupStartCamera_() {
  const error = document.getElementById("kitPickupError");
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Câmera indisponível. Use um navegador atualizado e conexão segura (HTTPS).");
    kitPickupStopCamera_();
    kitPickupCameraStream_ = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});
    const video = document.getElementById("kitPickupVideo");
    video.srcObject = kitPickupCameraStream_;
    document.getElementById("kitPickupCameraArea").hidden = false;
    await video.play();
    error.hidden = true;
  } catch (e) {
    kitPickupStopCamera_();
    error.textContent = e.message || "Não foi possível acessar a câmera.";
    error.hidden = false;
  }
}

document.getElementById("kitPickupOpenCamera")?.addEventListener("click",kitPickupStartCamera_);
document.getElementById("kitPickupCloseCamera")?.addEventListener("click",kitPickupStopCamera_);
document.getElementById("kitPickupTakePhoto")?.addEventListener("click",async()=>{
  const video=document.getElementById("kitPickupVideo");
  if(!video?.videoWidth) return;
  const canvas=document.createElement("canvas");
  canvas.width=video.videoWidth; canvas.height=video.videoHeight;
  canvas.getContext("2d").drawImage(video,0,0,canvas.width,canvas.height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",0.88));
  if(!blob) return;
  try { await prepararFotoRetiradaKit_(new File([blob],"retirada-kit.jpg",{type:"image/jpeg"})); kitPickupStopCamera_(); }
  catch(e) { const error=document.getElementById("kitPickupError"); error.textContent=e.message; error.hidden=false; }
});

document.getElementById("kitPickupSelf")?.addEventListener("change",event=>{
  const other=document.getElementById("kitPickupOtherWrap");
  other.hidden=event.target.checked;
  if(event.target.checked) document.getElementById("kitPickupOtherName").value="";
});

async function prepararFotoRetiradaKit_(file) {
  if (!file) { limparKitPickupPreview_(); return; }
  if (!file.type.startsWith("image/")) throw new Error("Selecione uma imagem.");
  if (file.size > 15 * 1024 * 1024) throw new Error("A foto original deve ter até 15 MB.");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  context.drawImage(bitmap,0,0,canvas.width,canvas.height);
  bitmap.close();
  const blob = await new Promise(resolve => canvas.toBlob(resolve,"image/jpeg",0.82));
  if (!blob || blob.size > 5 * 1024 * 1024) throw new Error("Não foi possível reduzir a foto para o limite de 5 MB.");
  limparKitPickupPreview_();
  kitPickupPhotoBlob_ = blob;
  kitPickupPreviewUrl_ = URL.createObjectURL(blob);
  const preview = document.getElementById("kitPickupPreview");
  preview.src = kitPickupPreviewUrl_;
  preview.hidden = false;
}

document.getElementById("kitPickupPhoto")?.addEventListener("change", async event => {
  const error = document.getElementById("kitPickupError");
  error.hidden = true;
  kitPickupStopCamera_();
  try { await prepararFotoRetiradaKit_(event.target.files?.[0]); }
  catch (e) { error.textContent = e.message; error.hidden = false; limparKitPickupPreview_(); }
});

document.getElementById("kitPickupsRows")?.addEventListener("click", event => {
  const button = event.target.closest("[data-kit-pickup]");
  if (!button) return;
  const item = kitPickupRows_.find(x => String(x.id) === String(button.dataset.kitPickup));
  if (item) abrirModalRetiradaKit_(item);
});

document.getElementById("confirmKitPickup")?.addEventListener("click", async () => {
  const item = kitPickupSelected_;
  const session = kitPickupSession_();
  const error = document.getElementById("kitPickupError");
  const button = document.getElementById("confirmKitPickup");
  error.hidden = true;
  if (!item || !session?.token) return;
  const isSelf = document.getElementById("kitPickupSelf")?.checked !== false;
  const pickupName = isSelf ? String(item.nome || "").trim() : String(document.getElementById("kitPickupOtherName")?.value || "").trim();
  if (!pickupName) {
    error.textContent = "Informe o nome de quem está retirando o kit.";
    error.hidden = false;
    return;
  }
  if (!kitPickupPhotoBlob_) {
    error.textContent = "A foto de quem está recebendo o kit é obrigatória.";
    error.hidden = false;
    return;
  }
  button.disabled = true;
  button.textContent = "ENVIANDO FOTO E REGISTRANDO...";
  try {
    const base64 = await new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
      reader.onerror = () => reject(new Error("Não foi possível ler a foto."));
      reader.readAsDataURL(kitPickupPhotoBlob_);
    });
    await kitPickupRequest_("/admin/kit-pickups",{
      token:session.token,evento:EVENTO_ATUAL,action:"registrar",
      registration_id:item.id,mime_type:"image/jpeg",file_base64:base64,picked_up_by_name:pickupName
    });
    fecharModalRetiradaKit_();
    await carregarRetiradaKits();
    kitPickupToast_("success","RETIRADA REGISTRADA","Foto salva e retirada do kit registrada com sucesso.");
  } catch (e) {
    error.textContent = e.message || "Não foi possível registrar a retirada.";
    error.hidden = false;
  } finally {
    button.disabled = false;
    button.textContent = "CONFIRMAR RETIRADA";
  }
});

document.getElementById("closeKitPickupModal")?.addEventListener("click",fecharModalRetiradaKit_);
document.getElementById("cancelKitPickup")?.addEventListener("click",fecharModalRetiradaKit_);
document.getElementById("kitPickupModal")?.addEventListener("click",event=>{
  if(event.target.id==="kitPickupModal") fecharModalRetiradaKit_();
});
document.getElementById("refreshKitPickups")?.addEventListener("click",carregarRetiradaKits);
["kitSearch","kitStatusFilter","kitCategoryFilter"].forEach(id=>{
  document.getElementById(id)?.addEventListener(id==="kitSearch"?"input":"change",renderizarRetiradaKits_);
});
document.getElementById("eventoAtual")?.addEventListener("change",()=>{
  if(document.getElementById("kits")?.classList.contains("active")) carregarRetiradaKits();
});
