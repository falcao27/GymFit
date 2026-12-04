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
```

**Fotos e vídeos ficam só no aparelho** (não vão para a nuvem). Para o aluno ver o vídeo de um exercício
cadastrado pelo personal, use **link do YouTube**.

## Funcionalidades

- **Treino:** fichas com exercícios e vídeo, cronômetro, check por série (metas tipo `15,12,10,8`),
  descanso automático, sugestão de progressão de carga, treino salvo a cada toque (não se perde ao sair do app),
  notificação de treino em andamento e lembrete para finalizar.
- **Alimentação:** metas calculadas pelo perfil/objetivo, plano diário com gramas (base TACO),
  registro de refeições com foto + **análise por IA** (Claude), água.
- **Progresso:** peso, % gordura, cintura, calorias de 14 dias, evolução de carga, semana em círculos.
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

## Análise de foto com IA

A foto é enviada para a função [api/analyze-meal.js](api/analyze-meal.js) na Vercel, que:
- só aceita usuários logados (valida o token do Firebase);
- guarda a chave da Anthropic no servidor (nunca vai para o navegador);
- usa o modelo `claude-opus-5-5` com saída estruturada (JSON) e fallback automático em caso de recusa;
- limita cada usuário a 30 análises por hora (por instância da função).

**Custo:** você paga o uso de todos os usuários. Como qualquer pessoa pode criar conta, acompanhe o uso no
console da Anthropic e defina um limite de gastos lá. Se precisar, restrinja a IA a alunos com personal
(verificando o `tenantId` no servidor) ou crie uma cota diária no Firestore.

## Arquivos

| Arquivo | Função |
|---|---|
| `index.html`, `styles.css` | Estrutura e visual (temas claro/noturno no topo do CSS) |
| `app.js` | Telas: login/cadastro, Início, Treino, Dieta, Progresso, Perfil, Meus alunos |
| `auth.js` | Login, cadastro, personal/aluno, convites |
| `db.js` | Firestore (dados, com cache offline) + IndexedDB (fotos/vídeos locais) |
| `firebase-config.js` | Configuração do seu projeto Firebase |
| `firestore.rules` | Regras de segurança (isolamento entre tenants) |
| `api/analyze-meal.js` | Função da Vercel que chama o Claude |
| `nutrition.js`, `charts.js` | Cálculo da dieta e gráficos |
| `sw.js`, `manifest.json`, `icon.svg` | PWA (instalação e offline) |

> As metas de dieta são estimativas e não substituem nutricionista ou médico.
