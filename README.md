# Convivência de Jovens 2027 — Inscrições

Sistema de inscrições da Convivência de Jovens 2027 (29 a 31 de janeiro, Chácara Villas).

| Página | Endereço | Quem usa |
|---|---|---|
| Formulário de inscrição | `/` (index.html) | Os jovens, pelo link enviado no grupo |
| Painel da organização | `/admin` (admin.html) | Organização, com e-mail e senha |

Os dados ficam no **Supabase**, o código no **GitHub**, e o site é publicado pelo **Netlify**.

---

## 1. Criar o banco no Supabase (uma vez)

1. Entre em https://supabase.com, depois clique em **New project**. Use a região **South America (São Paulo)**.
2. No menu da esquerda, abra **SQL Editor**, depois **New query**. Cole todo o arquivo `supabase/schema.sql` e clique em **Run**.
3. Libere os e-mails da organização. Ainda no SQL Editor, rode:
   ```sql
   insert into public.organizadores (email) values ('seuemail@gmail.com'), ('emaildaingrid@gmail.com');
   ```
4. Crie os logins:
   - Abra **Authentication**, depois **Users**, depois **Add user**, depois **Create new user**.
   - Use o mesmo e-mail liberado no passo 3, crie uma senha e marque **Auto Confirm User**.
5. Feche o cadastro livre de usuários: em **Authentication**, abra **Sign In / Providers** e desligue **Allow new users to sign up**.
6. Copie as chaves: em **Project Settings**, abra **API** (ou **Data API**) e pegue a **Project URL** e a chave **anon public**.
   Cole as duas no arquivo `config.js`. A chave **anon** pode ficar no site. **Nunca** use a chave `service_role`.

## 2. Banner

Coloque a imagem do banner na raiz do projeto com o nome **`banner.jpg`**. Ela aparece no topo e nos PDFs.

## 3. Publicar no Netlify ligado ao GitHub

**Use o mesmo site do Netlify que a Ingrid já usa.** Assim, as inscrições que estão salvas no navegador dela podem ser levadas para a nuvem (passo 5).

1. No Netlify, abra o site atual da Convivência.
2. Entre em **Site configuration**, depois **Build & deploy**, depois **Link repository** (ou **Link site to Git**).
3. Escolha o GitHub e o repositório `convivencia-jovens-2027`. Deixe **Build command** vazio e coloque `.` em **Publish directory**.
4. A partir de agora, cada alteração enviada ao GitHub publica o site sozinha.

## 4. Configurar o evento

Entre em `/admin` e abra **Configurar evento**. Confira o valor (R$ 250), a entrada mínima (R$ 50) e o nome e o **WhatsApp da Ingrid**. Esse é o número para onde o jovem é levado ao terminar a inscrição.

Ali também dá para **fechar as inscrições pelo link** quando acabarem as vagas.

## 5. Trazer as inscrições antigas (versão Netlify sem nuvem)

A versão antiga guardava tudo **no navegador** de quem usava. Há dois caminhos:

**A) Pelo navegador da Ingrid (recomendado)**
1. Faça o passo 3 primeiro, para que o site continue no **mesmo endereço**.
2. No mesmo aparelho e no mesmo navegador que a Ingrid usava, abra `endereço-do-site/admin` e faça login.
3. Toque em **Mais opções**, depois em **Importar deste navegador**, depois em **Enviar para a nuvem**.
   Nada é apagado do navegador. Se for feito duas vezes, nada é duplicado.

**B) Pelo Excel**
1. **Antes** de publicar a versão nova, abra a versão antiga, toque em **Gerar relatório** e baixe o **Excel completo**.
2. No painel novo, toque em **Mais opções**, depois em **Importar do Excel completo**, e escolha o arquivo.
   Inscrições com o mesmo nome e a mesma data de nascimento são ignoradas.

## Como funciona o link público

- O jovem preenche nome, nascimento, WhatsApp, CPF (opcional) e a forma de pagamento: à vista, ou entrada mínima de R$ 50 e o restante em 1x, 2x ou 3x.
- Ao enviar, a inscrição entra no banco como **Em aberto**, com o selo **pelo link**, e recebe um número (ex.: `5TEVR3`).
- Em seguida, o WhatsApp abre com a mensagem pronta para a Ingrid. Ela responde confirmando, e o jovem fica com a confirmação na conversa.
- No painel, a inscrição tem o botão **WhatsApp do jovem**, que envia uma confirmação pronta.

## Segurança

- O link público **só consegue criar** inscrição. Ele não lê, não altera, não apaga e não marca parcela como paga. Isso é garantido pelas regras (RLS) em `supabase/schema.sql`.
- Só os e-mails da tabela `organizadores` veem os dados, e mesmo assim só depois de fazer login.
- A lista tem dados pessoais de jovens (nascimento, CPF, telefone). Libere o painel só para quem precisa.

## Arquivos

```
index.html          formulário público
admin.html          painel da organização
config.js           URL e chave anon do Supabase
assets/comum.js     funções compartilhadas
assets/painel.js    lógica do painel
assets/estilo.css   visual
supabase/schema.sql tabelas e regras de segurança
banner.jpg          banner do evento (adicionar)
netlify.toml        configuração do Netlify
```
