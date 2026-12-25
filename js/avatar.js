/* Gerador de avatar: foto e composição permanecem no navegador do atleta. */
(() => {
  const cfg = window.MTB_CONFIG || {};
  const $ = id => document.getElementById(id);
  const canvas = $("avatarCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const OUTPUT_WIDTH = 1080;
  const OUTPUT_HEIGHT = 1920;
  let W = OUTPUT_WIDTH, H = OUTPUT_HEIGHT;
  const photoInput = $("avatarPhoto");
  const zoomInput = $("avatarZoom");
  const downloadButton = $("btnDownloadAvatar");
  const emptyState = $("avatarEmpty");
  const message = $("avatarMessage");
  let photo = null, objectUrl = "", zoom = 1, offsetX = 0, offsetY = 0;
  let dragging = false, lastX = 0, lastY = 0;
  const frame = new Image();
  frame.onload = () => {
    // Saída vertical 9:16, pronta para Stories do Instagram.
    W = OUTPUT_WIDTH;
    H = OUTPUT_HEIGHT;
    canvas.width = W;
    canvas.height = H;
    draw();
  };
  frame.src = "./assets/docs/ModuraItaitingaMtbRace.webp";

  function status(text) { message.textContent = text; }
  function updateZoomValue() {
    const percent = Math.round(Number(zoomInput.value) * 100);
    zoomInput.setAttribute("aria-valuetext", percent + "% de zoom");
  }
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
      ctx.save(); ctx.beginPath(); ctx.rect(18*(W/720),18*(W/720),W-36*(W/720),H-36*(W/720)); ctx.clip();
      ctx.drawImage(photo,r.x,r.y,r.width,r.height); ctx.restore();
    } else {
      const grad=ctx.createLinearGradient(0,0,W,H);
      grad.addColorStop(0,"#273323"); grad.addColorStop(1,"#101710");
      ctx.fillStyle=grad;ctx.fillRect(0,0,W,H);
    }

    // Aplica a moldura oficial em PNG sobre a foto.
    if (frame.complete && frame.naturalWidth > 0) {
      ctx.drawImage(frame, 0, 0, W, H);
    }

    const name=$("avatarName").value.trim();
    const team=$("avatarTeam").value.trim();
    const select=$("avatarCategory");
    const category=select.value ? select.options[select.selectedIndex].text.trim() : "";
    const scale=W/720;
    const details=[];
    if(name) details.push({text:trimText(name.toUpperCase(),30),size:66*scale,weight:800,type:"name"});
    if(team) details.push({text:trimText(team,36),size:48*scale,weight:700});
    if(category) details.push({text:trimText(category.toUpperCase(),40),size:44*scale,weight:700});

    if(details.length) {
      ctx.save();
      ctx.textAlign="center";
      ctx.textBaseline="alphabetic";
      ctx.fillStyle="#ffffff";
      const lineHeights=details.map(item=>item.size*0.96);
      const gap=2*scale;
      const totalHeight=lineHeights.reduce((sum,height)=>sum+height,0)+gap*(details.length-1);
      let baseline=H-42*scale-totalHeight+lineHeights[0]*0.82;
      details.forEach((item,index)=>{
        if(item.type==="name") drawRacingName(item,baseline,scale);
        else {
          ctx.font=`${item.weight} ${item.size}px "Barlow Condensed", sans-serif`;
          ctx.fillText(item.text,W/2,baseline,W-100*scale);
        }
        baseline+=lineHeights[index]+gap;
      });
      ctx.restore();
    }
    emptyState.hidden=Boolean(photo);
    canvas.parentElement.classList.toggle("avatar-no-photo",!photo);
    downloadButton.disabled=!photo;
    canvas.setAttribute("aria-label", photo
      ? "Prévia do avatar com foto carregada. Ajuste o enquadramento usando as setas do teclado ou arrastando a imagem."
      : "Prévia do avatar vazia. Insira uma foto para começar a edição.");
  }
  function drawRacingName(item,baseline,scale) {
    const text=item.text;
    const maxWidth=W-190*scale;
    ctx.save();
    ctx.translate(W/2,baseline);
    // Inclinação sutil para dar sensação de movimento sem prejudicar a leitura.
    ctx.transform(1,0,-0.105,1,0,0);
    ctx.font=`italic 800 ${item.size}px "Barlow Condensed", sans-serif`;
    ctx.textAlign="center";
    ctx.textBaseline="alphabetic";
    ctx.lineJoin="bevel";
    ctx.miterLimit=2;
    const measured=Math.min(ctx.measureText(text).width,maxWidth);
    const half=measured/2;

    // Contorno e sombra escura para destacar o nome sobre qualquer fotografia.
    ctx.shadowColor="rgba(0,0,0,.72)";
    ctx.shadowBlur=9*scale;
    ctx.shadowOffsetX=3*scale;
    ctx.shadowOffsetY=5*scale;
    ctx.lineWidth=8*scale;
    ctx.strokeStyle="#111510";
    ctx.strokeText(text,0,0,maxWidth);
    ctx.shadowColor="transparent";
    ctx.fillStyle="#ffffff";
    ctx.fillText(text,0,0,maxWidth);

    // Filete de velocidade em verde e cortes diagonais em laranja.
    ctx.shadowBlur=0;
    ctx.lineWidth=7*scale;
    ctx.strokeStyle="#a3e635";
    ctx.beginPath();
    ctx.moveTo(-half*.58,8*scale);
    ctx.lineTo(half*.48,8*scale);
    ctx.stroke();

    ctx.strokeStyle="#ff8a24";
    ctx.lineWidth=5*scale;
    ctx.beginPath();
    ctx.moveTo(half*.58,-item.size*.76);
    ctx.lineTo(half*.72,-item.size*.76);
    ctx.moveTo(half*.66,-item.size*.62);
    ctx.lineTo(half*.80,-item.size*.62);
    ctx.stroke();

    ctx.restore();
  }

  function trimText(text,max) {
    if(text.length<=max)return text;
    return text.slice(0,max-1).trimEnd()+"…";
  }
  async function loadCategories() {
    const select=$("avatarCategory"), note=$("avatarCategoryStatus");
    try {
      const eventId=String(cfg.EVENT_ID || "").trim();
      if(!eventId) throw new Error("Não foi possível identificar o evento deste avatar.");
      const url=cfg.API_BASE_URL.replace(/\/$/,"")+"/public/categories?evento="+encodeURIComponent(eventId);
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
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl=URL.createObjectURL(file);
    photo=null;
    zoom=1;
    offsetX=0;
    offsetY=0;
    zoomInput.value="1";
    zoomInput.disabled=true;
    updateZoomValue();
    downloadButton.disabled=true;
    status("Carregando a foto selecionada...");
    draw();
    const img=new Image();
    img.onload=()=>{
      photo=img;
      zoomInput.disabled=false;
      updateZoomValue();
      status("Foto carregada. Arraste para ajustar o enquadramento.");
      draw();
    };
    img.onerror=()=>{
      URL.revokeObjectURL(objectUrl);
      objectUrl="";
      photo=null;
      photoInput.value="";
      zoomInput.disabled=true;
      draw();
      status("Não foi possível abrir essa imagem. Selecione outro arquivo JPG, PNG ou WEBP.");
    };
    img.src=objectUrl;
  });
  ["avatarName","avatarTeam","avatarCategory"].forEach(id=>$(id).addEventListener("input",draw));
  $("avatarCategory").addEventListener("change",draw);
  zoomInput.addEventListener("input",()=>{zoom=Number(zoomInput.value);updateZoomValue();draw();});
  canvas.addEventListener("keydown", event => {
    if (!photo || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    const step = event.shiftKey ? 40 : 12;
    if (event.key === "ArrowLeft") offsetX -= step;
    if (event.key === "ArrowRight") offsetX += step;
    if (event.key === "ArrowUp") offsetY -= step;
    if (event.key === "ArrowDown") offsetY += step;
    draw();
    const direction = { ArrowLeft: "para a esquerda", ArrowRight: "para a direita", ArrowUp: "para cima", ArrowDown: "para baixo" }[event.key];
    status("Foto movida " + direction + ". Posição atual: horizontal " + Math.round(offsetX) + " pixels e vertical " + Math.round(offsetY) + " pixels.");
  });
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
    if(!photo){status("Escolha uma foto para gerar o avatar.");return;}
    canvas.toBlob(blob=>{
      if(!blob){status("Não foi possível gerar a imagem. Tente novamente.");return;}
      const url=URL.createObjectURL(blob),a=document.createElement("a");
      const safeName=$("avatarName").value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/gi,"-").replace(/^-|-$/g,"").toLowerCase() || "atleta";
      a.href=url;a.download="itaitinga-mtb-avatar-"+safeName+".jpg";document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1000);status("Avatar para Instagram Stories gerado em JPEG (1080 × 1920).");
    },"image/jpeg",0.98);
  });
  draw();
  loadCategories();
})();
