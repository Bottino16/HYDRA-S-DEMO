# HYDRA-S-DEMO

Demonstração independente do TCC HYDRA-S, exclusivamente em **SIMULAÇÃO**. Não conecta Arduino, portas COM, bombas físicas ou MySQL. Projeto para hardware: [HYDRA-S](https://github.com/Bottino16/HYDRA-S).

## Instalação e execução

Requisitos: Node.js 20.19 ou superior e npm. No Windows:

```powershell
npm ci --omit=dev --ignore-scripts
Copy-Item .env.example .env
$demoSecret = node -e "process.stdout.write(require('crypto').randomBytes(48).toString('hex'))"
(Get-Content .env) -replace '^SESSION_SECRET=.*', "SESSION_SECRET=$demoSecret" | Set-Content .env
.\INICIAR-DEMO.ps1
```

Defina a senha MASTER no terminal; ela não é armazenada no repositório. Usuário `master_demo`, endereço http://localhost:3002/login.html. Mantenha a janela aberta; Ctrl+C encerra. Arquivos privados e sessões são independentes do projeto físico.

## Funcionalidades

- Digital Twin Rio → Poço → Caixa → Plantação e sensores simulados.
- Três bombas livres e simultâneas em MANUAL; AUTO e agendamentos preservados.
- Porcentagens e litros simulados, com referências geométricas de 25 L e 6 L.
- Histórico, configurações e temas claro/escuro.
- Botão **Acessar como visitante**, sem cadastro: simulação individual por sessão, por 30 minutos, sem administração e sem interferir no MASTER.
- Assistente do Solo com Ollama local (`llama3.2:3b`), limites e proteções de memória. Visitante: 3 solicitações/hora e 6/dia; respostas dependem do serviço/modelo disponível. Não há API paga como fallback.

## ngrok opcional

Configure o authtoken no agente ngrok local, nunca neste repositório. Execute:

```powershell
.\INICIAR-DEMO.ps1 -Ngrok -Domain https://SEU-DOMINIO.ngrok-free.dev
```

O inicializador configura origem HTTPS, cookies e sessão para o domínio escolhido e pede confirmação para publicar. O computador e o túnel precisam permanecer ativos. `public/hydra-demo-qr.png` aponta para o domínio da apresentação; gere outro QR se mudar o endereço.

## Limitações e segurança

Dados em memória são temporários e se perdem ao reiniciar. São permitidas até 50 visitas simultâneas. CSRF, sessão HttpOnly e permissões administrativas são preservados. Código Arduino mantido apenas como referência/dependência de constantes do simulador; esta DEMO não é ferramenta de gravação nem comprova funcionamento físico. Firmware operacional não foi integralmente validado fisicamente.

## Verificação focada

`npm test` verifica login, bombas, simultaneidade, sensores e agenda. `node --test test/guest-demo.test.js` verifica isolamento dos visitantes e negativas de autorização/CSRF. Testes não comprovam a precisão do Ollama real.
