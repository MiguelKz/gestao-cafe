# Entrar com Google

O botão aparece nas telas de login e de cadastro **somente depois** de configurar uma credencial sua no Google. É gratuito.

## 1. Criar a credencial

1. Abra <https://console.cloud.google.com/> com a sua conta Google e crie um projeto (ex.: "Gestão do Café").
2. Em **APIs e serviços → Tela de consentimento OAuth** (ou "Google Auth Platform"), preencha o nome do app e o e-mail de suporte, e escolha o público **Externo**. Enquanto o app estiver em "Teste", só entram os e-mails cadastrados como usuários de teste.
3. Em **Credenciais → Criar credenciais → ID do cliente OAuth**, escolha **Aplicativo da Web**.
4. Em **URIs de redirecionamento autorizados**, adicione exatamente o endereço do seu sistema seguido de `/api/auth/google/retorno`:

| Onde roda | URI |
|---|---|
| Docker local | `http://localhost:3200/api/auth/google/retorno` |
| `npm run dev` | `http://localhost:3100/api/auth/google/retorno` |
| Servidor | `https://SEU-DOMINIO/api/auth/google/retorno` |

5. Copie o **ID do cliente** e a **chave secreta**.

## 2. Informar ao sistema

Acrescente ao arquivo `.env` na pasta do projeto (no servidor, ao `.env.producao`):

```
GOOGLE_CLIENT_ID=seu-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=sua-chave
```

A chave secreta é uma senha: não envie por mensagem e não coloque no Git (o `.env` já é ignorado).

Depois reinicie o sistema. No Docker local:

```
docker compose -f docker-compose.local.yml up -d --build
```

## Como as contas se juntam

- E-mail novo: a conta é criada, já com o e-mail confirmado.
- E-mail que já tem conta, sendo `@gmail.com` ou de um domínio administrado pelo Google: passa a entrar na mesma conta. Se ela nunca confirmou o e-mail, a senha antiga e as sessões abertas são anuladas, porque podem ter sido criadas por outra pessoa.
- Outros e-mails que já têm conta: é preciso entrar com a senha.
- Quem entrou pelo Google e precisar de uma senha (para excluir a conta, por exemplo) cria uma em **Esqueci a senha**.
