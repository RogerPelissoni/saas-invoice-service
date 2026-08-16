# saas-invoice-service

Microsserviço de **estudo**, escrito em Node.js, propositalmente separado do
`saas-api` (Laravel). Não importa nada do backend, não conhece nenhuma
classe PHP — a única coisa que os liga é o RabbitMQ.

## Por que ele existe

Serve pra responder na prática a pergunta "RabbitMQ só faz sentido com
microsserviços?" — sim, e este é o exemplo mínimo disso: um consumidor em
**outra linguagem**, rodando em **outro processo**, reagindo ao mesmo evento
de domínio (`account_movement.registered`) que o Laravel publica, sem que o
Laravel saiba que ele existe.

## O que ele faz

Escuta o exchange `account_movements` (topic, mesmo que o `saas-api` usa) e,
pra cada mensagem, "envia" uma nota fiscal fake por e-mail — na prática, um
e-mail via SMTP pro Mailpit (o mesmo servidor fake que o Laravel usa em
dev), só pra você ver na inbox (http://localhost:8025) que **dois processos
completamente diferentes** reagiram à mesma baixa: o Laravel manda a
notificação normal, e este serviço manda a "nota fiscal".

## Rodando via docker-compose

Já está registrado no `saas-docker/docker-compose.yml` como o serviço
`invoice-service`. Sobe junto com o resto:

```bash
docker compose up -d invoice-service
docker compose logs -f invoice-service
```

## Rodando local (sem Docker)

```bash
npm install
RABBITMQ_HOST=localhost RABBITMQ_PORT=5672 MAIL_HOST=localhost MAIL_PORT=1025 npm start
```
