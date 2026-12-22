# AppFit — treino, dieta e progresso

App mobile (PWA) multitenant para **personal trainers e seus alunos**. Roda no navegador do celular
e pode ser instalado na tela inicial. Backend: **Firebase** (login + banco). Hospedagem: **Vercel** via **GitHub**.

## Como funciona o multitenant

- **Personal** cria a conta → ganha um "espaço" (tenant) e um **código de convite** (ex.: `7QQBAA`).
- **Aluno** cria a conta com o código (ou pelo link `https://seu-app.vercel.app/?convite=7QQBAA`).
  Também pode criar sem código e entrar no personal depois (Perfil → Conta).
- O personal vê a lista em **Meus alunos**, abre um aluno e usa o app "como ele": monta treinos,
  ajusta dieta, vê progresso. Uma faixa no topo mostra qual aluno está aberto.
- Cada aluno só vê os próprios dados. O personal só vê alunos do próprio tenant.
  Quem garante isso são as regras do Firestore ([firestore.rules](firestore.rules)), não o app.

Dados no Firestore:

```
tenants/{tenantId}          { name, ownerUid, inviteCode }
inviteCodes/{CODIGO}        { tenantId, tenantName }
users/{uid}                 { name, email, role: 'personal'|'aluno', tenantId, ...perfil e metas }
users/{uid}/workouts|sessions|meals|weights|kv/{id}
users/{uid}/assessments/{id}     avaliações físicas (só o personal grava; o aluno lê)
```

**Fotos e vídeos ficam só no aparelho** (não vão para a nuvem). Para o aluno ver o vídeo de um exercício
cadastrado pelo personal, use **link do YouTube**.

## Funcionalidades

- **Treino:** fichas com exercícios e vídeo, cronômetro, check por série (metas tipo `15,12,10,8`),
  descanso automático, sugestão de progressão de carga, treino salvo a cada toque (não se perde ao sair do app),
  notificação de treino em andamento e lembrete para finalizar.
- **Treinos com IA:** o perfil do aluno tem o nível (iniciante / já treina / atleta). Em Treinos → "✨ Montar com IA",
  a IA monta as fichas pelo nível, objetivo, dias por semana, tempo, local e limitações; a pessoa revisa antes de salvar
  (função [api/generate-workouts.js](api/generate-workouts.js); não envia nome nem e-mail).
- **Alimentação:** metas calculadas pelo perfil/objetivo, plano diário com gramas (base TACO; cada refeição do plano
  abre ao tocar), água. **Registrar refeição:** um alimento por linha, em gramas ("Arroz 150 g") ou medida caseira
  ("2 ovos", "1 colher de sopa de azeite", "200 ml de leite"). Tudo é calculado no aparelho, sem internet, com a tabela
  de alimentos; o que não for reconhecido a pessoa completa com sugestões. A IA é opcional e só roda ao tocar no botão
  (linhas que faltaram ou leitura do visor da balança). O app compara a soma dos alimentos com o peso da balança.
- **Meta diária:** a Dieta mostra quanto falta / faltou para bater as calorias do dia; no Progresso, o gráfico de 14 dias
  pinta cada dia (verde = batida ±10%, vermelho listrado = abaixo, laranja = acima) e conta os dias sem meta batida.
- **Progresso:** peso, % gordura, cintura, calorias de 14 dias, evolução de carga, semana em círculos.
- **Avaliação física:** na aba Avaliação, o personal escolhe o aluno e registra peso, perímetros, dobras do adipômetro (mm)
  e, se quiser, bioimpedância. O % de gordura sai das tabelas do manual do adipômetro (Durnin/Womersley e Jackson/Pollock);
  soma fora da tabela gera erro, nunca uma estimativa. Ao salvar, gera um relatório em PDF. O aluno consulta e baixa o PDF.
- **Visual:** paleta `#7D4A9B` / `#0C3269` / `#F0EDF4`, modo claro e noturno.

---

## Passo a passo para publicar

### 1. Firebase

1. Crie um projeto em https://console.firebase.google.com.
2. **Authentication → Sign-in method:** ative **E-mail/senha** e **Google**.
3. **Firestore Database → Criar banco de dados** (modo produção, região `southamerica-east1` se quiser São Paulo).
4. **Firestore → Regras:** cole o conteúdo de [firestore.rules](firestore.rules) e publique
   (ou, com a Firebase CLI: `firebase deploy --only firestore:rules`).
5. **Configurações do projeto → Seus apps → Web (`</>`):** registre um app e copie o objeto `firebaseConfig`
   para [firebase-config.js](firebase-config.js).
6. Depois do deploy na Vercel: **Authentication → Settings → Authorized domains** → adicione
   `seu-app.vercel.app` (e seu domínio próprio, se tiver). Sem isso o login com Google falha.

### 2. GitHub

```bash
git init
git add .
git commit -m "AppFit"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/appfit.git
git push -u origin main
```

O `.gitignore` já exclui `node_modules`, `.env` e `.vercel`. O `firebase-config.js` pode ir para o GitHub:
esses valores não são secretos.

### 3. Vercel

1. https://vercel.com → **Add New → Project → Import** o repositório do GitHub.
2. **Framework Preset:** `Other`. Build Command e Output Directory: deixe vazio.
3. **Environment Variables:**
   - `ANTHROPIC_API_KEY`: sua chave da API Anthropic (https://console.anthropic.com)
   - `FIREBASE_PROJECT_ID`: o `projectId` do Firebase
4. **Deploy.** Cada `git push` na `main` publica uma nova versão automaticamente.

### Testar no computador

```bash
npm install
npx vercel dev        # roda o site + a função /api/analyze-meal (usa as variáveis da Vercel)
```

Ou só o site (sem a análise por IA): `python -m http.server 8080` e abra http://localhost:8080.
`localhost` já é domínio autorizado no Firebase por padrão.

---

## Cálculo da refeição com IA

Só quando a pessoa toca num botão de IA (linhas não reconhecidas ou leitura do visor da balança) o app chama a função
[api/analyze-meal.js](api/analyze-meal.js) na Vercel, que:
- só aceita usuários logados (valida o token do Firebase);
- guarda a chave da Anthropic no servidor (nunca vai para o navegador);
- usa o modelo `claude-opus-5-5` com saída estruturada (JSON) e fallback automático em caso de recusa;
- só atende personais liberados por você e os alunos deles, dentro dos limites abaixo.

### Liberar a IA e controlar o custo

Você paga o uso de todos os usuários, então a IA começa **bloqueada para todos**. Para liberar um personal (e os alunos dele):

1. Publique o [firestore.rules](firestore.rules) atual (Console do Firebase → Firestore → Regras).
2. Em Firestore → Dados → `users`, abra o documento do personal e copie o valor de `tenantId`.
3. Crie a coleção `aiAccess` e, nela, um documento cujo **ID é esse `tenantId`**. Campos opcionais:
   - `monthly` (tipo `int64`; em alguns consoles aparece como `number`): limite mensal só deste personal, ex.: `500`;
   - `active` (boolean): `false` suspende. Apagar o documento também bloqueia.

Vale na hora, sem novo deploy. Limites padrão (mude com variáveis de ambiente na Vercel):

| Variável | Padrão | Limita |
|---|---|---|
| `AI_USER_DAILY` | 20 | usos por pessoa por dia (refeição + treino) |
| `AI_TENANT_MONTHLY` | 300 | usos por mês do personal somado aos alunos |

O uso é contado antes de chamar a IA; se a IA falhar, aquele uso continua contado. Os contadores ficam em `aiUserUsage` e
`aiTenantUsage`, e as regras só deixam subir. Se o banco não responder, a IA nega. Defina também um limite de gastos no
console da Anthropic: é a última barreira.

## Uso sem internet

Depois de aberto **uma vez com internet** (já com a conta conectada), o app abre offline com os dados daquele aparelho. O que for
registrado fica guardado e é enviado sozinho quando a conexão volta. O [sw.js](sw.js) guarda os arquivos do app e o SDK do Firebase.

- Precisam de internet: entrar na conta, IA, vídeos do YouTube e, para o personal, alunos que ele nunca abriu naquele aparelho.
- Ao criar um arquivo `.js` ou trocar a versão do Firebase, atualize o `sw.js` (`npm test` avisa se faltar) e aumente o número em `CACHE`.

## Segurança

- **Regras do Firestore** ([firestore.rules](firestore.rules)) isolam os tenants: aluno só vê os próprios dados;
  personal só vê alunos do próprio tenant; ninguém muda o próprio papel; e-mail do perfil = e-mail da conta.
  **Sempre que este arquivo mudar, publique de novo** (Console → Firestore → Regras).
- **XSS:** todo dado vindo do banco é escapado antes de ir para a tela, e a **CSP** (em [vercel.json](vercel.json))
  bloqueia scripts de terceiros e código inline. Se editar o `<script>` dentro do `index.html`, recalcule o hash
  `sha256-...` da CSP, senão o tema não é aplicado ao abrir.
- **IA:** as funções em `api/` exigem login válido (token do Firebase) e personal liberado em `aiAccess`; limite por
  dia e por mês no Firestore. `AI_OPEN_TO_ALL=1` na Vercel libera qualquer conta e desliga o limite mensal: evite.
- **Sair da conta** apaga o cache offline do aparelho (se não houver alterações pendentes de envio).
- Convites têm 8 caracteres (≈ 1 trilhão de combinações).

Recomendações no console (não dá para fazer pelo código):
1. **Anthropic:** defina um limite mensal de gastos.
2. **Firebase App Check** (reCAPTCHA Enterprise) para Firestore e Auth: bloqueia scripts/robôs usando seu projeto.
3. **Google Cloud → APIs e serviços → Credenciais:** restrinja a chave de API do navegador aos domínios do app
   (`*.vercel.app`, seu domínio, `localhost`).
4. **Firebase Authentication → Configurações:** ative a proteção contra enumeração de e-mails e uma política de
   senha mais forte (ex.: 8+ caracteres).
5. **Google Cloud → Faturamento:** crie um alerta de orçamento.

## Arquivos

| Arquivo | Função |
|---|---|
| `index.html`, `styles.css` | Estrutura e visual (temas claro/noturno no topo do CSS) |
| `app.js` | Telas: login/cadastro, Início, Treino, Dieta, Progresso, Perfil, Meus alunos |
| `auth.js` | Login, cadastro, personal/aluno, convites |
| `db.js` | Firestore (dados, com cache offline) + IndexedDB (fotos/vídeos locais) |
| `firebase-config.js` | Configuração do seu projeto Firebase |
| `firestore.rules` | Regras de segurança (isolamento entre tenants) |
| `api/analyze-meal.js` | Função da Vercel: lê a balança e calcula alimentos fora da tabela (Claude) |
| `api/generate-workouts.js` | Função da Vercel: monta treinos com IA |
| `assessment.js`, `bodyfat.js`, `guides.js`, `report.js` | Avaliação física: tela, cálculo do % de gordura, figuras de onde medir e PDF (usa `vendor/jspdf.umd.min.js`) |
| `tests/` | Testes do cálculo de gordura e da dieta (`npm test`) |
| `nutrition.js`, `foods.js`, `measures.js`, `charts.js` | Cálculo da dieta, tabela de alimentos (TACO), medidas caseiras e gráficos |
| `sw.js`, `manifest.json`, `icon.svg` | PWA (instalação e offline) |

> As metas de dieta são estimativas e não substituem nutricionista ou médico.
