# Nuvio Web

Aplicação web (SPA 100% estática) inspirada no **Nuvio**, compatível com addons do protocolo **Stremio/Nuvio v3** e projetada para rodar gratuitamente no **GitHub Pages** sem necessidade de backend.

## Principais Recursos

- **100% Client-Side:** Perfis isolados, addons, favoritos e histórico ("Continuar Assistindo") salvos localmente via `IndexedDB` + `localStorage`, com exportação e importação de **Backup JSON**.
- **Protocolo Stremio/Nuvio v3:** Já vem com o **Cinemeta** configurado. Suporte a `catalog`, `meta`, `stream` e `subtitles`, conversão automática de `stremio://` para `https://`, reordenação de prioridade e busca unificada.
- **CORS Proxy Opcional:** Requisições diretas aos addons por padrão, com campo opcional de *CORS Proxy URL* nas Configurações.
- **Player Web + Fallback:** `hls.js` para `.m3u8`/HLS, HTML5 nativo para MP4/WebM, conversão de `.srt`/`.ass` para **WebVTT** direto no navegador, sincronização de legenda (delay em ms), upload local, PiP, velocidade, "Próximo Episódio" nos 30s finais e botões para copiar link ou abrir no **VLC** / **Infuse**.

---

## Como Publicar no GitHub Pages (Passo a Passo)

1. **Crie um repositório no GitHub** (ex.: `nuvio-web`).
2. **Suba os arquivos desta pasta para a branch `main`:**
   ```bash
   git init
   git add .
   git commit -m "feat: initial Nuvio Web SPA"
   git branch -M main
   git remote add origin https://github.com/SEU_USUARIO/nuvio-web.git
   git push -u origin main
   ```
   > **Dica:** Gere também o `package-lock.json` rodando `npm install` antes do commit para que o workflow use `npm ci` com cache.
3. **Ative o GitHub Pages:**
   - Acesse seu repositório no GitHub → **Settings** → **Pages**.
   - Em **Build and deployment → Source**, selecione **GitHub Actions**.
4. **Acompanhe o Deploy:**
   - Na aba **Actions**, o workflow **Deploy Nuvio Web to GitHub Pages** fará o `npm run build` e publicará a pasta `dist/` automaticamente a cada push na `main`.
   - Ao finalizar, o link público (`https://SEU_USUARIO.github.io/nuvio-web/`) aparecerá na etapa de deploy.

---

## CORS Proxy Opcional (TorBox e Addons sem CORS)

A API do **TorBox** (`api.torbox.app`) e alguns addons de terceiros não enviam cabeçalhos CORS para navegadores. Para usá-los direto no GitHub Pages e no Safari do iOS:

1. Acesse [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages** → **Create Worker** (plano gratuito).
2. Cole o código de [`cloudflare-worker/cors-proxy.js`](./cloudflare-worker/cors-proxy.js) e clique em **Deploy**.
3. Copie a URL gerada (`https://seu-worker.workers.dev/?url=`), cole em **Configurações → CORS Proxy URL** no Nuvio Web e ative a chave.

---

## Desenvolvimento Local

```bash
npm install
npm run dev
```

Para validar tipos e gerar a build estática em `dist/`:

```bash
npm run build
```
