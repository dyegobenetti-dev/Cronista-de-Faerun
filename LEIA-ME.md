# Cronista de Faerûn

Aplicativo web instalável (PWA) para gravar, transcrever e analisar sessões de D&D 3.5.

## Publicar (necessário: o microfone só funciona em https)
1. Descompacte o arquivo.
2. Arraste a pasta `cronista` para https://app.netlify.com/drop (ou publique no GitHub Pages).
3. Abra o endereço gerado no celular. Android/Chrome: menu > "Adicionar à tela inicial". iPhone/Safari: Compartilhar > "Adicionar à Tela de Início".
Instale antes de cadastrar dados: no iPhone, o app instalado e o Safari guardam dados separados.

## Configurar
1. Ajustes: cole a chave criada em https://aistudio.google.com/apikey
2. Mesa: nome da campanha, glossário e uma amostra de voz de 10 s por pessoa (até 8).

## Usar
Sessões > Iniciar gravação. Celular no centro da mesa, na tomada, com a tela ligada. Ao encerrar, toque em "Transcrever e analisar".

## Mapa de Faerûn (aba Mapa)
- Base: mapa e marcadores do [LoreMaps](https://loremaps.net/maps/faerun/) (arte da Pocket Plane Group). As imagens e os 297 marcadores oficiais são carregados direto do LoreMaps, com crédito, e ficam em cache no aparelho depois do primeiro uso. Nada disso é redistribuído neste pacote. Se o endereço mudar, ajuste em Ajustes.
- Novo marcador: monstro, bandidos, perigo, caverna, base, floresta (área), trilha (linha), ruína, povoado, templo, tesouro, PNJ, missão e outro. Cada um aceita situação (ativo, neutralizado, aliado, evitado) e notas.
- Visitas: em qualquer lugar, oficial ou da campanha, registre data, sessão, data em Faerûn e nota. Lugares visitados ficam vermelhos (oficiais) ou com contorno contínuo.
- Trilhas mostram a extensão aproximada em milhas e os dias de viagem a pé (24 milhas por dia).
- Na sessão analisada, a aba Locais tem "Abrir no mapa" ou "Marcar no mapa", e a aba Mapa lista o que foi visitado nela.
- Camadas filtra por tipo ou só visitados. Diário lista todas as visitas por data.
- Ajustes > Dados do mapa: exportar e importar (mescla) os marcadores com a mesa.

Leaflet 1.9.4 (BSD-2) está incluído; veja LICENSE-leaflet.txt.

## Áudio
Na sessão, "Exportar áudio" compartilha (ou baixa) os trechos gravados, de 5 em 5 minutos, em arquivos numerados. "Apagar áudio" libera espaço depois de transcrever.

## Importar sessão
Na lista de sessões, "Importar sessão" aceita o JSON (restaura falas, análise e marcações) ou o texto exportado (restaura a transcrição; depois toque em "Transcrever e analisar" para gerar a análise). Serve para trazer sessões de outro aparelho ou endereço. O áudio não vai nesses arquivos; exporte-o à parte.

## Campanhas e memória
A lista de sessões abre sempre na campanha selecionada (seletor no topo; "Nova campanha" cria outra). Ela mostra as sessões jogadas em ordem, com "Ver transcrição" em cada uma e uma busca em todas as transcrições. Pessoas da mesa, glossário, mapa e memória pertencem a cada campanha.
"Memória da campanha" reúne resumo geral, linha do tempo, personagens, PNJs, locais, itens, missões e segredos. É atualizada sozinha depois da análise de cada sessão e usada como contexto nas análises seguintes. Suas "Notas do mestre" valem mais do que a análise automática. Se uma sessão for reanalisada ou excluída, a memória é refeita sessão por sessão.

## Áudio guardado no app
O áudio é gravado em disco, parte por parte, numa pasta que o app cria sozinho (campanhas/<campanha>/<sessão>/parte-NN). Em "Retranscrever do áudio" a sessão é transcrita de novo a partir dessa pasta; "Anexar áudio" recoloca arquivos exportados antes. Atenção: essa pasta é privada do app e não aparece no gerenciador de arquivos do celular. Para ter cópia visível, use "Exportar áudio". Em navegadores sem essa pasta (Safari anterior ao 26), o áudio fica no banco do app, com o mesmo funcionamento. Gravações da versão anterior são movidas para a pasta ao abrir.

## Instalar e usar sem internet
Android/Chrome: botão "Instalar" na lista de sessões (ou menu > Instalar app). iPhone/Safari: Compartilhar > Adicionar à Tela de Início. Depois de aberto uma vez com internet, o app, o mapa já visto e todas as sessões abrem sem conexão; gravar e exportar também. Transcrever e analisar exigem internet. Ajustes mostra o estado do armazenamento e do uso offline. Ao publicar nova versão, use o mesmo endereço, ou os dados ficam no endereço antigo.

## Continuar em outro aparelho
Duas formas, sem enviar áudio nem amostras de voz:
1. Arquivo: "Exportar campanha" gera um pacote (transcrições, análises, memória, mesa, mapa). Em outro aparelho, "Importar campanha" mescla; vale a versão mais recente de cada sessão.
2. GitHub (automático): crie um repositório privado com um README e um token "Fine-grained" restrito a ele, permissão Contents leitura e escrita. Em Ajustes, preencha usuário/repositório, branch e token nos dois aparelhos e toque em "Sincronizar agora". Daí em diante o app sincroniza ao abrir e depois de salvar. O token fica em texto simples no aparelho; use um token só desse repositório. Regras: vale a edição mais recente de cada sessão, de cada lugar do mapa e da campanha; exclusões se propagam; cada aparelho precisa gravar as amostras de voz.
Se duas pessoas editarem o mesmo item ao mesmo tempo, a edição mais antiga se perde.
