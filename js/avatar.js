/* Gerador de avatar: foto e composição permanecem no navegador do atleta. */
(() => {
  const cfg = window.MTB_CONFIG || {};
  const $ = id => document.getElementById(id);
  const canvas = $("avatarCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height;
  const photoInput = $("avatarPhoto");
  const zoomInput = $("avatarZoom");
  const downloadButton = $("btnDownloadAvatar");
  const emptyState = $("avatarEmpty");
  const message = $("avatarMessage");
  let photo = null, objectUrl = "", zoom = 1, offsetX = 0, offsetY = 0;
  let dragging = false, lastX = 0, lastY = 0;

  function status(text) { message.textContent = text; }
  function fitRect() {
    if (!photo) return null;
    const scale = Math.max(W / photo.naturalWidth, H / photo.naturalHeight) * zoom;
    const width = photo.naturalWidth * scale, height = photo.naturalHeight * scale;
    return {x:(W-width)/2+offsetX,y:(H-height)/2+offsetY,width,height};
  }
  function draw() {
    ctx.clearRect(0,0,W,H);
    ctx.fillStyle="#101710"; ctx.fillRect(0,0,W,H);
    if (photo) {
      const r=fitRect();
      ctx.save(); ctx.beginPath(); ctx.rect(18,18,W-36,H-36); ctx.clip();
      ctx.drawImage(photo,r.x,r.y,r.width,r.height); ctx.restore();
    } else {
      const grad=ctx.createLinearGradient(0,0,W,H);
      grad.addColorStop(0,"#273323"); grad.addColorStop(1,"#101710");
      ctx.fillStyle=grad;ctx.fillRect(0,0,W,H);
    }

    // Moldura temporária: será substituída pela arte oficial depois.
    ctx.fillStyle="rgba(7,10,7,.82)";
    ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(W,0);ctx.lineTo(W,178);ctx.lineTo(0,235);ctx.closePath();ctx.fill();
    ctx.fillStyle="#b7e34b";ctx.fillRect(0,0,16,H);
    ctx.fillStyle="#ff8a24";ctx.fillRect(16,H-190,W-16,12);
    ctx.strokeStyle="#b7e34b";ctx.lineWidth=5;ctx.strokeRect(18,18,W-36,H-36);
    ctx.fillStyle="#b7e34b";ctx.font="800 29px Arial";ctx.fillText("ITAITINGA MTB RACE",48,68);
    ctx.fillStyle="#fff";ctx.font="900 54px Arial";ctx.fillText("ATLETA",48,133);
    ctx.fillStyle="#ff8a24";ctx.font="900 32px Arial";ctx.fillText("CONFIRMADO",48,174);

    const name=$("avatarName").value.trim() || "NOME DO ATLETA";
    const team=$("avatarTeam").value.trim() || "EQUIPE";
    const select=$("avatarCategory");
    const category=select.value ? select.options[select.selectedIndex].text : "CATEGORIA";
    ctx.fillStyle="#fff";ctx.font="900 42px Arial";
    ctx.fillText(trimText(name,30),48,H-118);
    ctx.fillStyle="#d6dfce";ctx.font="600 25px Arial";
    ctx.fillText(trimText(team,36),48,H-76);
    ctx.fillStyle="#b7e34b";ctx.font="800 23px Arial";
    ctx.fillText(trimText(category.toUpperCase(),40),48,H-39);
    ctx.strokeStyle="rgba(255,255,255,.75)";ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(48, H-145);ctx.lineTo(W-48,H-145);ctx.stroke();
    emptyState.hidden=Boolean(photo);
    downloadButton.disabled=!(photo && $("avatarName").value.trim() && select.value);
  }
  function trimText(text,max) {
    if(text.length<=max)return text;
    return text.slice(0,max-1).trimEnd()+"…";
  }
  async function loadCategories() {
    const select=$("avatarCategory"), note=$("avatarCategoryStatus");
    try {
      const url=cfg.API_BASE_URL.replace(/\/$/,"")+"/public/categories?evento="+encodeURIComponent(cfg.EVENT_ID || "MTB2026");
      const response=await fetch(url,{headers:{Accept:"application/json"}});
      const result=await response.json();
      if(!response.ok || !result.sucesso || !Array.isArray(result.dados?.categorias)) throw new Error(result.mensagem || "Não foi possível carregar as categorias.");
      const list=result.dados.categorias;
      select.innerHTML='<option value="">Selecione sua categoria...</option>'+list.map(cat=>{
        const name=String(cat.name || "");
        return '<option value="'+escapeAttr(name)+'">'+escapeHtml(name)+'</option>';
      }).join("");
      note.textContent=list.length+" categoria(s) carregada(s) do cadastro do evento.";
    } catch(error) {
      select.innerHTML='<option value="">Categorias indisponíveis</option>';
      note.textContent="Não foi possível consultar as categorias no momento. Tente atualizar a página.";
      status(error.message || "Falha ao carregar categorias.");
    }
    draw();
  }
  function escapeHtml(v){return String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
  function escapeAttr(v){return escapeHtml(v);}

  $("btnCreateAvatar").addEventListener("click",()=>photoInput.click());
  photoInput.addEventListener("change",()=>{
    const file=photoInput.files?.[0]; if(!file)return;
    if(!["image/jpeg","image/png","image/webp"].includes(file.type)){status("Escolha uma imagem JPG, PNG ou WEBP.");photoInput.value="";return;}
    if(file.size>15*1024*1024){status("A foto deve ter no máximo 15 MB.");photoInput.value="";return;}
    if(objectUrl)URL.revokeObjectURL(objectUrl);
    objectUrl=URL.createObjectURL(file);
    const img=new Image();
    img.onload=()=>{photo=img;zoom=1;offsetX=0;offsetY=0;zoomInput.value="1";zoomInput.disabled=false;status("Foto carregada. Arraste para ajustar o enquadramento.");draw();};
    img.onerror=()=>status("Não foi possível abrir essa imagem.");
    img.src=objectUrl;
  });
  ["avatarName","avatarTeam","avatarCategory"].forEach(id=>$(id).addEventListener("input",draw));
  $("avatarCategory").addEventListener("change",draw);
  zoomInput.addEventListener("input",()=>{zoom=Number(zoomInput.value);draw();});
  canvas.addEventListener("pointerdown",e=>{if(!photo)return;dragging=true;lastX=e.clientX;lastY=e.clientY;canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener("pointermove",e=>{
    if(!dragging)return;
    const rect=canvas.getBoundingClientRect(),sx=W/rect.width,sy=H/rect.height;
    offsetX+=(e.clientX-lastX)*sx;offsetY+=(e.clientY-lastY)*sy;
    lastX=e.clientX;lastY=e.clientY;draw();
  });
  const stopDrag=()=>{dragging=false;};
  canvas.addEventListener("pointerup",stopDrag);canvas.addEventListener("pointercancel",stopDrag);
  downloadButton.addEventListener("click",()=>{
    if(!photo || !$("avatarName").value.trim() || !$("avatarCategory").value){status("Preencha o nome, selecione a categoria e escolha uma foto.");return;}
    canvas.toBlob(blob=>{
      if(!blob){status("Não foi possível gerar a imagem. Tente novamente.");return;}
      const url=URL.createObjectURL(blob),a=document.createElement("a");
      const safeName=$("avatarName").value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/gi,"-").replace(/^-|-$/g,"").toLowerCase() || "atleta";
      a.href=url;a.download="itaitinga-mtb-avatar-"+safeName+".png";document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1000);status("Avatar gerado! A imagem foi salva no seu dispositivo.");
    },"image/png");
  });
  draw();
  loadCategories();
})();
