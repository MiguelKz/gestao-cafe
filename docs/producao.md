# Publicação

## O que você precisa contratar

1. Um servidor Linux com Docker (para começar, 2 vCPU e 4 GB de memória costumam bastar; meça com uso real).
2. Um domínio apontado para o servidor, com as portas 80 e 443 abertas.
3. Um serviço de envio de e-mail (SMTP): confirmação de conta, senha, convites e resumos dependem dele.
4. Um lugar **fora do servidor** para guardar as cópias de segurança.
5. Opcionais: armazenamento S3, imagem de satélite e cotação do café (ver [mapa.md](mapa.md) e [fase-5.md](fase-5.md)).

## Subir

```bash
git clone https://github.com/MiguelKz/gestao-cafe.git && cd gestao-cafe
node scripts/preparar-producao.mjs   # cria .env.producao com segredos aleatórios
# preencha DOMINIO, WEB_URL, SMTP_URL e EMAIL_REMETENTE
docker compose -f infra/compose.yml --env-file .env.producao up -d --build
```

O certificado HTTPS é emitido e renovado pelo Caddy. As migrações do banco rodam sozinhas antes de a API subir.
Não rode `banco:demo` em produção.

**Atualizar:** `git pull` e repita o comando `up -d --build`. Faça um backup antes.

**Satélite:** as variáveis `NEXT_PUBLIC_MAPA_*` entram no build; coloque-as em `apps/web/.env.production.local`
e remova essa linha de exclusão do `.dockerignore`, ou ajuste o `Dockerfile` para recebê-las como argumentos.

## Notificações no aparelho

Cada pessoa liga em **Mensagens → Avisar neste aparelho**. Exige HTTPS (ou `localhost`), e o servidor precisa
alcançar pela internet os serviços de push do Google, da Mozilla, da Microsoft e da Apple.

As chaves que identificam o servidor são criadas no primeiro uso e guardadas no banco (entram no backup).
Para fixá-las no ambiente, defina `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY` (`npx web-push generate-vapid-keys`).
Trocar as chaves obriga todos a ligar os avisos de novo.

O aviso leva o nome de quem escreveu, o nome da fazenda e o começo da mensagem, criptografados entre o servidor
e o navegador, e pode aparecer na tela bloqueada. Sair da conta desliga os avisos do aparelho.

## Backup

O serviço `backup` grava uma vez por dia, em `backups/`, o banco e os arquivos, e guarda 14 dias (`MANTER_DIAS`).

```bash
C="docker compose -f infra/compose.yml --env-file .env.producao"
$C exec backup sh /scripts/backup.sh uma-vez        # backup agora
$C exec backup sh /scripts/testar-restauracao.sh    # restaura num banco temporário e compara
$C logs backup                                      # procure por "FALHA NO BACKUP"
```

- **Copie `backups/` para fora do servidor.** Sem isso, perder o disco é perder tudo.
- Se usar S3, os arquivos não entram neste backup: ligue o versionamento no provedor.
- Guarde o `.env.producao` em local seguro, separado.
- Teste a restauração todo mês. Não há aviso automático de falha.

### Restaurar de verdade

Substitui os dados atuais. Ensaie antes num servidor de teste: o procedimento abaixo ainda não foi executado por inteiro.

```bash
$C stop https web api
$C exec backup sh -c 'dropdb --force cafe && createdb cafe && pg_restore --exit-on-error --no-owner -d cafe /backups/banco-AAAAMMDD-HHMMSS.dump'
$C run --rm --no-deps -v "$PWD/backups:/backups:ro" api tar -xzf /backups/arquivos-AAAAMMDD-HHMMSS.tar.gz -C /dados
$C up -d
```

## Privacidade (LGPD)

O sistema oferece:

- **Baixar meus dados** e **Excluir minha conta**, em Minha conta.
- **Remover dados pessoais** de um funcionário arquivado, pelo proprietário.
- Confirmação de e-mail obrigatória em produção.

Isso não é conformidade completa. Antes de ter clientes, com um advogado:

- Publicar política de privacidade e termos de uso (o sistema não tem essas páginas).
- Definir bases legais, prazos de guarda e quem responde como encarregado.
- Informar na política que as notificações são entregues por serviços do Google, Mozilla, Microsoft ou Apple.
- Revisar o que fica após uma exclusão: registros financeiros de propriedades de terceiros, sem o nome;
  textos livres (observações, motivos) que alguém tenha digitado com nomes; e as cópias de backup, até expirarem.

## Limites conhecidos

- Um único servidor: se ele parar, o sistema para.
- Sem monitoramento nem alerta de indisponibilidade.
- O limite de tentativas e o resumo por e-mail supõem uma só instância da API.
- Anexos não passam por antivírus.
- Avisos por WhatsApp não foram feitos: exigem a API oficial, paga, com modelos aprovados.
- Mensagens: só há texto, e a tela precisa de internet.
- Notificações com o sistema fechado: testadas só no Edge, num computador. Não testadas em celular,
  Chrome, Firefox ou Safari. No iPhone, o sistema precisa estar na tela de início.
- O modo campo não foi testado num celular real.
