// saas-invoice-service
//
// Microsserviço de estudo: NÃO faz parte do código Laravel, não importa
// nada de lá, não sabe que "AccountMovementController" existe. A única
// coisa que liga este processo ao saas-api é o RabbitMQ — ambos falam o
// mesmo protocolo (AMQP), concordam no nome do exchange e no formato do
// JSON da mensagem. É esse desacoplamento que é o ponto do exercício.
//
// Fluxo: escuta o exchange "account_movements" (topic) e, para cada baixa
// registrada, finge enviar uma nota fiscal por e-mail (via Mailpit, o
// mesmo SMTP fake que o Laravel usa em dev).

const amqp = require('amqplib');
const nodemailer = require('nodemailer');

const RABBITMQ_HOST = process.env.RABBITMQ_HOST || 'rabbitmq';
const RABBITMQ_PORT = process.env.RABBITMQ_PORT || 5672;
const RABBITMQ_USER = process.env.RABBITMQ_USER || 'guest';
const RABBITMQ_PASSWORD = process.env.RABBITMQ_PASSWORD || 'guest';
const EXCHANGE = process.env.RABBITMQ_EXCHANGE || 'account_movements';

// Fila própria deste serviço. Se o saas-api também tiver um consumer
// (rabbitmq:consume-account-movements), as duas filas recebem a MESMA
// mensagem de forma independente — cada uma "amarrada" no exchange com
// seu próprio binding.
const QUEUE = 'invoice_service.account_movements';
const ROUTING_PATTERN = 'account_movement.*';

const MAIL_HOST = process.env.MAIL_HOST || 'mailpit';
const MAIL_PORT = Number(process.env.MAIL_PORT || 1025);

const mailer = nodemailer.createTransport({
  host: MAIL_HOST,
  port: MAIL_PORT,
  secure: false,
  tls: { rejectUnauthorized: false },
});

async function sendFakeInvoiceEmail(data) {
  const to = data.person_email || 'sem-email@example.com';

  const info = await mailer.sendMail({
    from: '"Serviço de Notas Fiscais (Node)" <invoices@saas.local>',
    to,
    subject: `Nota fiscal (fake) - ${data.title ?? 'sem título'}`,
    text: [
      'Este e-mail foi gerado por um microsserviço em Node.js,',
      'completamente separado do backend Laravel.',
      '',
      `Título: ${data.title}`,
      `Valor da baixa: R$ ${data.amount}`,
      `Saldo restante: R$ ${data.balance}`,
      `Tipo: ${data.tp_movement}`,
      `Pessoa: ${data.person_name} <${data.person_email}>`,
      '',
      `Recebido via RabbitMQ - exchange "${EXCHANGE}", routing key "account_movement.registered".`,
    ].join('\n'),
  });

  console.log(`[invoice-service] "nota fiscal" fake enviada para ${to} (messageId=${info.messageId})`);
}

async function main() {
  const url = `amqp://${RABBITMQ_USER}:${RABBITMQ_PASSWORD}@${RABBITMQ_HOST}:${RABBITMQ_PORT}`;
  const connection = await amqp.connect(url);
  const channel = await connection.createChannel();

  // Mesmo exchange que o lado Laravel declara. Declarar é idempotente:
  // se já existir com a mesma config, não faz nada.
  await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
  await channel.assertQueue(QUEUE, { durable: true });
  await channel.bindQueue(QUEUE, EXCHANGE, ROUTING_PATTERN);

  console.log(`[invoice-service] aguardando mensagens em "${QUEUE}" (bind: "${ROUTING_PATTERN}") em ${RABBITMQ_HOST}:${RABBITMQ_PORT}...`);

  channel.consume(QUEUE, async (msg) => {
    if (!msg) return;

    const data = JSON.parse(msg.content.toString());
    console.log(`[invoice-service] mensagem recebida (routing key: ${msg.fields.routingKey}):`, data);

    try {
      await sendFakeInvoiceEmail(data);
      channel.ack(msg);
    } catch (err) {
      console.error('[invoice-service] falha ao processar mensagem, devolvendo pra fila:', err.message);
      // requeue=true: a mensagem volta pro início da fila pra tentar de novo.
      channel.nack(msg, false, true);
    }
  });
}

main().catch((err) => {
  console.error('[invoice-service] erro fatal:', err);
  process.exit(1);
});
