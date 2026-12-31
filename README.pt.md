<div align="center">

<img src=".github/logo.svg" alt="Logo do MediaHarvest" width="120" height="120">

# MediaHarvest

**Um painel do DevTools que captura toda imagem e vídeo que uma página carrega.**<br>
Filtre, visualize e baixe com um clique. Uma extensão para Chrome e Brave.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/obrenoalvim/media-harvest?style=flat&logo=github&color=3b82f6)](https://github.com/obrenoalvim/media-harvest/stargazers)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-4285F4?logo=googlechrome&logoColor=white)](public/extension/manifest.json)
[![Chrome | Brave](https://img.shields.io/badge/Chrome_%7C_Brave-DevTools-3b82f6)](#instalar-a-extensão)

[English](README.md) · **Português**

[O que faz](#o-que-faz) · [Instalar a extensão](#instalar-a-extensão) · [Funcionalidades](#funcionalidades) · [Estrutura](#estrutura) · [Perguntas frequentes](#perguntas-frequentes)

<img src=".github/social-preview.png" alt="media-harvest: Every image and video a page loads." width="860">

</div>

---

Uma extensão de DevTools para Chrome/Brave que captura toda imagem e vídeo das requisições de rede de uma página, mais a landing page dela.

## O que faz

Abra o DevTools em qualquer página e a aba **MediaHarvest** lista toda imagem e vídeo que a página carrega, conforme as requisições acontecem. Filtre, visualize e baixe o que precisar.

## Instalar a extensão

1. Vá em `chrome://extensions` (ou `brave://extensions`)
2. Ative o **Modo do desenvolvedor**
3. Clique em **Carregar sem compactação** e selecione `public/extension`
4. Abra o DevTools (F12) em qualquer página. A aba **MediaHarvest** captura imagens e vídeos conforme carregam, com filtro e download

## Funcionalidades

- **Captura ao vivo** de imagens e vídeos das requisições de rede da página, com status "Listening"
- **Filtros** de imagens e vídeos, filtro de tamanho ("Any size") e uma busca por URL, domínio ou nome de arquivo
- **Pré-visualização** de cada item capturado antes de baixar
- **Selecionar arquivos** com a caixa de cada card, Shift+clique para um intervalo, e baixar só os selecionados
- **Baixar tudo que está filtrado** com um clique, ou baixar itens individualmente
- Modo **Auto-download**
- **Totais** de imagens, vídeos e tamanho total
- Botão para **limpar** a mídia capturada, e **Show cleared** para trazer de volta o que você limpou
- Também pega mídia inline em `data:` URI

## Estrutura

- `public/extension/`: a extensão de DevTools em si (carregue essa pasta como extensão sem compactação)
- `src/`, `index.html`: a landing page de divulgação (Vite + React + Tailwind)

## Landing page

Requer Node.js 20.19 ou mais novo.

```bash
npm install
npm run dev      # servidor de desenvolvimento
npm run build    # build de produção
```

---

## Perguntas frequentes

**Quais navegadores suporta?**
Chrome e Brave. É uma extensão Manifest V3, e a versão mínima do Chrome é a 88.

**Por que pede acesso a todos os sites?**
O manifest pede acesso de host a todas as URLs para o painel enxergar as requisições de mídia em qualquer site onde você abrir o DevTools. As outras permissões são `downloads`, `storage` e `activeTab`.

**Dá pra baixar tudo de uma vez?**
Dá. Use o botão de baixar tudo para salvar todos os itens que batem com os filtros atuais.

**Está na Chrome Web Store?**
Ainda não. Instale como extensão sem compactação, como mostrado acima.

## Mais ferramentas para devs do mesmo autor

- [**youtube-live-analyzer**](https://github.com/obrenoalvim/youtube-live-analyzer): extensão para Chrome que ranqueia os assuntos discutidos no chat de uma live do YouTube.
- [**echoport**](https://github.com/obrenoalvim/echoport): scanner de portas localhost em tempo real para devs.
- [**diff-viewer**](https://github.com/obrenoalvim/diff-viewer): compare dois textos e veja o que mudou, no navegador.

## Contribuindo

Bug ou ideia? Abra uma issue ou um PR. Veja o [CONTRIBUTING.pt-BR.md](CONTRIBUTING.pt-BR.md) e o [changelog](CHANGELOG.md).

## Licença

[MIT](LICENSE)

---

<div align="center">

Se o MediaHarvest te poupou uma caçada na aba Network, uma ⭐ ajuda outras pessoas a encontrá-lo.

<sub>**Tópicos:** chrome-extension · devtools · media-downloader · image-downloader · video-downloader · manifest-v3 · brave-extension · network-inspector</sub>

</div>
