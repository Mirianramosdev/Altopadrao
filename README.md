# Alto Padrão — back-end de agendamento (Raissa Nail Design)

Back-end mínimo para o site de agendamento da Raíssa resolver o problema
de duas clientes marcarem o mesmo horário. O site continua igual por fora
(mesmo endereço, mesmo formulário, mesma confirmação por WhatsApp); por
dentro, cada reserva passa a ser gravada e o horário reservado some das
opções.

## Arquitetura

- **Netlify Functions** (JavaScript, CommonJS) + **Netlify Blobs**
  (banco chave-valor da própria Netlify). Não precisa de nenhuma conta
  nova, nenhum serviço externo e nenhum custo extra.
- Store do Blobs: `agendamentos`.
  - Reserva: chave `booking:AAAA-MM-DD:HH:MM`, valor JSON com
    `date, time, name, phone, service, coupon, createdAt`.
  - Bloqueio manual: chave `blocked:AAAA-MM-DD:HH:MM`, valor JSON com
    `date, time, reason, createdAt`.
- Não foi criada nenhuma regra nova de negócio: não há bloqueio de
  domingo nem de datas passadas além do mínimo "hoje" no campo de data.
  Só horários reservados/bloqueados ficam indisponíveis.

## Arquivos

- `index.html` — cópia do `index-original.html` com as mudanças mínimas:
  data mínima = hoje; ao escolher a data, busca a disponibilidade e
  tira da lista os horários ocupados (quem chega depois nem vê o
  horário já reservado; se o dia estiver cheio, mostra "Todos os
  horários deste dia já foram reservados"); ao enviar,
  reserva o horário no back-end antes de ir para o WhatsApp; se o
  horário foi pego nesse meio tempo, avisa e não redireciona. Também
  corrige o bug dos valores duplicados: "Manutenção Simples" /
  "Manutenção Decorada" e "Postiça Realista" / "Soft Gel" agora têm
  valores diferentes, então a mensagem do WhatsApp e a reserva guardam
  a variante e o preço exatos. Todo o resto (design, textos, galeria,
  cursos, serviços, sobre, Instagram, mapa, rodapé) está idêntico.
- `admin.html` — área da Raíssa (não tem link na página principal):
  login por senha, lista os agendamentos do mês com botão de cancelar/
  liberar e um formulário para bloquear um horário manualmente.
- `netlify/functions/availability.js` — `GET ?month=AAAA-MM`, devolve
  `{ "AAAA-MM-DD": ["08:30", ...] }` com os horários ocupados do mês.
- `netlify/functions/book.js` — `POST {date, time, name, phone,
  service, coupon}`; valida data (não pode ser passada, no fuso
  America/Sao_Paulo), horário (um dos seis fixos) e campos; devolve
  409 quando o horário já está reservado/bloqueado.
- `netlify/functions/admin.js` — `POST {action, password, ...}`; a
  senha é conferida no servidor contra a variável de ambiente
  `ADMIN_PASSWORD`. Ações: `list` (mês), `cancel` (libera o horário),
  `block` (bloqueia manualmente).
- `netlify.toml` — publica a raiz e aponta o diretório de functions.
- `package.json` — dependência `@netlify/blobs`.
- `index-original.html` — cópia intacta do arquivo original, só para
  referência (não vai para o deploy).

## Como publicar (sem tirar o site do ar)

1. No GitHub, no repositório `Mirianramosdev/Altopadrao`, crie a branch
   `backend-bloqueio` a partir da `main`.
2. Suba estes arquivos na branch (substituindo o `index.html` e
   adicionando `admin.html`, `netlify.toml`, `package.json` e a pasta
   `netlify/functions/`). Não suba o `index-original.html`.
3. No Netlify, em Site settings → Environment variables, crie
   `ADMIN_PASSWORD` com a senha que a Raíssa vai usar na área dela
   (escolha uma senha e guarde com ela; não fica no código).
4. O deploy da branch gera um **Deploy Preview** com endereço próprio.
   Teste nele, sem tocar no site ao vivo:
   - abra a página, escolha uma data e reserve um horário → o horário
     some das opções ao escolher a data de novo;
   - tente reservar o mesmo horário outra vez → é recusado com o aviso;
   - entre em `/admin.html` com a senha → o agendamento aparece na
     lista; cancele → o horário volta a ficar livre;
   - bloqueie um horário na área dela → ele aparece como indisponível.
5. Só depois dos testes, faça o merge da branch `backend-bloqueio`
   para a `main`. O deploy de produção sai sozinho.

## Observações importantes

- **Os Blobs são separados por contexto de deploy**: os agendamentos de
  teste feitos no Deploy Preview NÃO vão para a produção. A produção
  começa vazia.
- **Agendamentos feitos só pelo WhatsApp antes desta mudança não estão
  no sistema.** A Raíssa vai avisar as clientes (stories/mensagem) para
  agendarem novamente pelo site, ou pode bloquear os horários já
  confirmados direto na área dela (`/admin.html`).
- **As functions usam o formato Lambda (`exports.handler`)**: nesse modo o ambiente do Blobs não vem configurado sozinho — é preciso chamar `connectLambda(event)` antes do `getStore`, senão dá `MissingBlobsEnvironmentError`. É por isso que as functions abrem o store com `openStore(event)` e não com `getStore('agendamentos')` direto.
- A verificação "horário livre?" seguida da gravação não é atômica:
  existe uma janela mínima de corrida se duas clientes reservarem o
  mesmo horário no mesmo instante. Para o volume deste salão é
  aceitável; o front-end também desabilita o horário assim que a data
  é escolhida, e o segundo envio recebe o erro 409.
- Os dados das clientes (nome e WhatsApp) ficam no Blobs da Netlify e
  só aparecem na área da Raíssa, protegida por senha.
