# Fartir Cut • Abertura em canvas

## O que mudou

A abertura usa somente um canvas e imagens WebP individuais. A versão anterior já usava canvas, com folhas de vários quadros e um MP4 alternativo. Ela podia escolher 736 px conforme a estimativa de rede. Agora a velocidade de rede não reduz a resolução das imagens. As imagens em movimento têm 1080 × 1080 px e as oito paradas têm 1440 × 1440 px.

O vídeo de demonstração abaixo da abertura continua com play, som opcional e controles próprios. O MP4 original da abertura foi arquivado fora da pasta do site.

## Estrutura a partir de cut/

| Arquivo ou pasta | Função |
| --- | --- |
| `index.html` | Canvas `#frames`, cartaz inicial, recorte SVG e demonstração `#sample`. |
| `cut-motion.js` | Gestos, inércia, paradas, pré-carregamento, decodificação e desenho. |
| `cut-motion.css` | Tamanho e posição do canvas em celular e computador. |
| `cut-scenes.js` | Textos e contornos que recortam o aparelho e os cartões. |
| `midia/frames/frame_0001.webp` até `frame_0540.webp` | Sequência local completa. Cerca de 34,4 MB no disco. |
| `midia/cenas/` | Cartazes JPEG usados na abertura e se faltar um quadro de parada. |
| `midia/demo-real.mp4` e `midia/demo-real.webm` | Vídeo independente de demonstração. |
| `midia/rolagem/`, `midia/quadros/`, `midia/paradas/` | Arquivos anteriores preservados para compatibilidade. A abertura nova não os solicita. |

## Tempo e gestos

O original tem 18 segundos a 30 FPS. A animação segue o deslocamento da página, de modo que o tempo que a pessoa leva para percorrê-la varia. O cálculo continua em `filmTime`. Cada trecho interpola o tempo entre duas paradas. O nome do arquivo usa `1 + Math.round(tempo * 30)`, com o tempo limitado a 15,55 segundos. O fechamento mantém a animação independente do logotipo até o fim dos 18 segundos. Os 72 arquivos finais foram extraídos para manter a sequência completa, mas não são baixados pela abertura.

| Parada | Tempo no filme | Arquivo |
| --- | --- | --- |
| 1 | 0 s | frame_0001.webp |
| 2 | 2,40 s | frame_0073.webp |
| 3 | 5,20 s | frame_0157.webp |
| 4 | 7,50 s | frame_0226.webp |
| 5 | 9,83 s | frame_0296.webp |
| 6 | 12,73 s | frame_0383.webp |
| 7 | 14,20 s | frame_0427.webp |
| 8 | 15,55 s | frame_0468.webp |

`requestAnimationFrame` sincroniza os desenhos com o navegador. A taxa efetiva depende da tela, do aparelho, da rede e da distância percorrida em cada gesto. Uma tela de 120 Hz não cria quadros adicionais no original. A posição atual pode ser inspecionada no atributo `data-frame` do canvas.

## Memória e nitidez

O navegador prioriza o quadro atual e os vizinhos, antecipa as paradas e preenche os intervalos da próxima cena. Durante a navegação por HTTP, mantém os arquivos já recebidos compactados em memória. A sequência usada na página soma cerca de 32,1 MB. Há até seis downloads e três decodificações simultâneas. O conjunto de imagens decodificadas acompanha a direção do gesto, com até 13 quadros próximos. Ao inverter o gesto, os arquivos já baixados podem ser reutilizados.

O canvas respeita a densidade de pixels da tela, entre 1080 e 1440 px de lado. Com economia de dados ou movimento reduzido, solicita só as paradas visitadas. Aberto diretamente por arquivo, usa imagens locais sem exigir servidor. Uma falha de carregamento não bloqueia o restante do site.

## Gerar novamente

Use uma pasta de saída separada e vazia. Com FFmpeg e o codificador libwebp disponíveis, rode o comando na pasta onde está a cópia do MP4 original.

```powershell
New-Item -ItemType Directory -Path extracao
ffmpeg -i fartir-cut.mp4 -map 0:v:0 -fps_mode passthrough -c:v libwebp -quality 91 -compression_level 4 -start_number 1 extracao/frame_%04d.webp
```

O comando reproduz a extração bruta. A versão de exibição também usa os originais com a correção de cor da tesoura entre os arquivos 0236 e 0444 e as oito renderizações de alta resolução da tabela. Para substituir as paradas, o número no nome em `midia/paradas/` começa em zero. Por exemplo, `295.webp` corresponde a `frame_0296.webp`. Preserve essas correções ao reexportar. Uma mudança de enquadramento ou duração exige rever também os contornos em `cut-scenes.js`.

## Conferência

Abra a página, avance por todas as paradas e volte. Confira o alinhamento das imagens e dos textos, a entrada em vantagens, a reprodução da demonstração e a rolagem livre no restante da página. Na aba Rede, a abertura deve solicitar arquivos de `midia/frames/`. O vídeo de demonstração só entra em cena ao usar o botão de reprodução.
