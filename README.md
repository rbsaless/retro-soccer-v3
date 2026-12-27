# Retro Soccer: World Edition

![Logo oficial](assets/logo-retro-soccer-world-edition.png)

Jogo de futebol retrô de seleções e clubes, feito em HTML, CSS e JavaScript puro, sem etapa de build.

**Jogar online:** https://raw.githack.com/rbsaless/retro-soccer-v3/main/index.html

## Controles

- Setas: mover
- S: passe
- D: chute (segure para carregar a força)
- E: correr
- ESC: pausar

## Estrutura

```text
index.html        página do jogo
css/              estilos
js/               lógica do jogo
js/data/          dados dos times
squads-data.js    elencos gerados (arquivo grande, fica na raiz)
musicas/          trilhas e sons
assets/           logo oficial e imagens do jogo
tools/            scripts de apoio (não fazem parte do jogo)
```

Para rodar localmente, sirva a pasta com qualquer servidor estático, por exemplo `python3 -m http.server`, e abra o endereço no navegador.
