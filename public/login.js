let csrfToken;
let loginRetryUntil=0,loginRetryTimer;
async function loginJson(response){
 if(response.redirected||!/^application\/(?:[\w.-]+\+)?json\b/i.test(response.headers.get('content-type')||''))throw new Error('O servidor de login está indisponível ou o link ngrok está offline. Confira se o HYDRA-S e o túnel estão ativos e recarregue a página.');
 let data;try{data=await response.json();}catch{throw new Error('O servidor retornou uma resposta inválida. Recarregue a página e tente novamente.');}
 if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('Resposta de autenticação inválida. Recarregue a página.');return data;
}
async function fazerLogin(){
 const button=document.getElementById('entrar'), error=document.getElementById('mensagem-erro');
 if(button.disabled)return;
 const form=document.getElementById('login-form'),progress=document.getElementById('login-progress');form.setAttribute('aria-busy','true');progress.textContent='Verificando suas credenciais…';
 error.style.display='none';button.disabled=true;button.textContent='Acessando...';
 try {
  if(!csrfToken){const response=await fetch('/api/auth/csrf',{cache:'no-store',credentials:'same-origin',headers:{Accept:'application/json'}}),data=await loginJson(response);if(!response.ok)throw new Error(data.mensagem||'Não foi possível iniciar o login.');if(typeof data.csrfToken!=='string'||!data.csrfToken)throw new Error('Não foi possível iniciar uma sessão segura. Recarregue a página.');csrfToken=data.csrfToken;}
  const response=await fetch('/api/login',{method:'POST',cache:'no-store',credentials:'same-origin',headers:{Accept:'application/json','Content-Type':'application/json','X-CSRF-Token':csrfToken},body:JSON.stringify({user:document.getElementById('campo-usuario').value.trim(),pass:document.getElementById('campo-senha').value})});
  const data=await loginJson(response);
  if(!response.ok){if(response.status===429){const seconds=Number(response.headers.get('Retry-After'));loginRetryUntil=Date.now()+Math.min(3600,Math.max(1,Number.isFinite(seconds)&&seconds>0?seconds:60))*1000;}throw new Error(data.mensagem||'Não foi possível entrar.');}
  if(data.sucesso!==true||!data.usuario||typeof data.csrfToken!=='string')throw new Error('O servidor não confirmou o login. Recarregue a página e tente novamente.');
  location.replace('/arthur.html');
 }catch(e){csrfToken=undefined;error.textContent=e instanceof TypeError?'Não foi possível conectar ao servidor. Confira se o HYDRA-S e o túnel ngrok estão ativos.':e.message;error.style.display='block';}
 finally{button.disabled=false;button.textContent='Entrar';form.setAttribute('aria-busy','false');progress.textContent='';if(loginRetryUntil>Date.now()){clearInterval(loginRetryTimer);const update=()=>{const seconds=Math.max(0,Math.ceil((loginRetryUntil-Date.now())/1000));button.disabled=seconds>0;button.textContent=seconds?'Aguarde '+seconds+' s':'Entrar';if(!seconds)clearInterval(loginRetryTimer);};update();loginRetryTimer=setInterval(update,1000);}}
}
document.getElementById('login-form').addEventListener('submit',e=>{e.preventDefault();fazerLogin();});

document.getElementById('acessar-visitante').addEventListener('click',async function(){
 this.disabled=true;const error=document.getElementById('mensagem-erro');error.style.display='none';
 try{const r=await fetch('/api/auth/csrf',{cache:'no-store'}),c=await loginJson(r);if(!r.ok)throw Error(c.mensagem||'Sessão indisponível.');const response=await fetch('/api/visitante',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':c.csrfToken},body:'{}'}),data=await loginJson(response);if(!response.ok)throw Error(data.mensagem||'Não foi possível iniciar a visita.');location.replace('/arthur.html?visitante=1');}catch(e){error.textContent=e.message;error.style.display='block';this.disabled=false;}
});
