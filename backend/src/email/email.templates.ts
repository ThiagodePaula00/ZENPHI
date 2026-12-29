import { EMAIL_LOGO_CID } from './email-logo.js';

export type EmailTemplate = {
  subject: string;
  html: string;
  text: string;
};

/** Escapes dynamic values before they touch HTML. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function paragraph(content: string): string {
  return `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#1a1a1a;">${content}</p>`;
}

function button(label: string, url: string): string {
  // Neutral gray stands out on both light and dark e-mail themes.
  return `<p style="margin:24px 0;"><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#6b7280;color:#fff;text-decoration:none;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;">${escapeHtml(label)}</a></p>`;
}

function layout(paragraphs: string[], footerNote?: string): string {
  // Inline CID image: works without a public URL and without remote image loading.
  const logoSrc = `cid:${EMAIL_LOGO_CID}`;

  return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>ZENφ</title>
  </head>
  <body style="margin:0;padding:24px;background:#f4f4f2;font-family:Arial,Helvetica,sans-serif;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e0;border-radius:12px;padding:32px;">
      <p style="margin:0 0 24px;"><img src="${escapeHtml(logoSrc)}" alt="ZENφ" width="120" height="52" style="display:block;border:0;width:120px;height:auto;" /></p>
      ${paragraphs.join('\n')}
      <hr style="border:0;border-top:1px solid #e4e4e0;margin:24px 0;" />
      <p style="margin:0;font-size:12px;line-height:1.6;color:#777;">${escapeHtml(
        footerNote ?? 'Se você não reconhece esta ação, ignore este e-mail ou fale com nosso suporte.',
      )}</p>
    </div>
  </body>
</html>`;
}

function plain(lines: string[]): string {
  return ['ZENφ', '', ...lines].join('\n');
}

export function verifyEmailTemplate(name: string, link: string): EmailTemplate {
  const safeName = escapeHtml(name);
  const subject = 'Confirme seu e-mail no ZENφ';

  return {
    subject,
    html: layout([
      paragraph(`Olá, ${safeName}.`),
      paragraph(
        'Confirme seu endereço de e-mail para concluir a configuração da sua conta. O link vale por 24 horas.',
      ),
      button('Confirmar e-mail', link),
      paragraph(
        'Se o botão não funcionar, copie e cole o endereço abaixo no navegador:<br /><span style="word-break:break-all;color:#555;">' +
          escapeHtml(link) +
          '</span>',
      ),
    ]),
    text: plain([
      `Olá, ${name}.`,
      '',
      'Confirme seu endereço de e-mail para concluir a configuração da sua conta.',
      'O link vale por 24 horas:',
      link,
      '',
      'Se você não criou esta conta, ignore este e-mail.',
    ]),
  };
}

export function welcomeTemplate(name: string): EmailTemplate {
  return {
    subject: 'Boas-vindas ao ZENφ',
    html: layout([
      paragraph(`Olá, ${escapeHtml(name)}.`),
      paragraph(
        'Sua conta no ZENφ está pronta. Aproveite para salvar seus favoritos e acompanhar as novidades da loja.',
      ),
    ]),
    text: plain([
      `Olá, ${name}.`,
      '',
      'Sua conta no ZENφ está pronta.',
      'Aproveite para salvar seus favoritos e acompanhar as novidades da loja.',
    ]),
  };
}

export function emailChangeConfirmTemplate(
  name: string,
  link: string,
): EmailTemplate {
  return {
    subject: 'Confirme seu novo e-mail no ZENφ',
    html: layout([
      paragraph(`Olá, ${escapeHtml(name)}.`),
      paragraph(
        'Foi pedida a troca do e-mail da sua conta no ZENφ para este endereço. Confirme para aplicar a mudança. O link vale por 1 hora.',
      ),
      button('Confirmar novo e-mail', link),
      paragraph(
        'Ao confirmar, todas as sessões abertas serão encerradas e você precisará entrar de novo.',
      ),
    ]),
    text: plain([
      `Olá, ${name}.`,
      '',
      'Foi pedida a troca do e-mail da sua conta no ZENφ para este endereço.',
      'Confirme para aplicar a mudança. O link vale por 1 hora:',
      link,
      '',
      'Ao confirmar, todas as sessões abertas serão encerradas.',
      'Se não foi você, ignore este e-mail e troque sua senha.',
    ]),
  };
}

export function emailChangeNotifyTemplate(
  name: string,
  newEmail: string,
  accountLink: string,
): EmailTemplate {
  const safeNewEmail = escapeHtml(newEmail);
  const subject = 'Solicitação de troca de e-mail na sua conta ZENφ';

  return {
    subject,
    html: layout([
      paragraph(`Olá, ${escapeHtml(name)}.`),
      paragraph(
        `Foi solicitada a troca do e-mail da sua conta ZENφ para <strong>${safeNewEmail}</strong>. Se não foi você, troque sua senha agora.`,
      ),
      paragraph(
        `Se você fez o pedido, confirme pelo link enviado para o novo endereço. <a href="${escapeHtml(accountLink)}" style="color:#111;">Acessar minha conta</a>`,
      ),
    ]),
    text: plain([
      `Olá, ${name}.`,
      '',
      `Foi solicitada a troca do e-mail da sua conta ZENφ para ${newEmail}.`,
      'Se não foi você, troque sua senha agora.',
      `Acesse sua conta: ${accountLink}`,
      '',
      'Se você fez o pedido, confirme pelo link enviado para o novo endereço.',
    ]),
  };
}

export function emailChangedTemplate(
  name: string,
  newEmail: string,
): EmailTemplate {
  return {
    subject: 'Seu e-mail foi alterado',
    html: layout([
      paragraph(`Olá, ${escapeHtml(name)}.`),
      paragraph(
        `O e-mail da sua conta ZENφ agora é <strong>${escapeHtml(newEmail)}</strong>. Todas as sessões anteriores foram encerradas.`,
      ),
    ]),
    text: plain([
      `Olá, ${name}.`,
      '',
      `O e-mail da sua conta ZENφ agora é ${newEmail}.`,
      'Todas as sessões anteriores foram encerradas.',
    ]),
  };
}

export function passwordResetTemplate(
  name: string,
  link: string,
): EmailTemplate {
  return {
    subject: 'Redefinir sua senha no ZENφ',
    html: layout([
      paragraph(`Olá, ${escapeHtml(name)}.`),
      paragraph(
        'Recebemos um pedido para redefinir sua senha. O link vale por 1 hora. Se não foi você, ignore este e-mail.',
      ),
      button('Redefinir senha', link),
      paragraph(
        'Se o botão não funcionar, copie e cole o endereço abaixo no navegador:<br /><span style="word-break:break-all;color:#555;">' +
          escapeHtml(link) +
          '</span>',
      ),
    ]),
    text: plain([
      `Olá, ${name}.`,
      '',
      'Recebemos um pedido para redefinir sua senha.',
      'O link vale por 1 hora:',
      link,
      '',
      'Se não foi você, ignore este e-mail.',
    ]),
  };
}

export function passwordChangedTemplate(name: string): EmailTemplate {
  return {
    subject: 'Sua senha foi alterada',
    html: layout([
      paragraph(`Olá, ${escapeHtml(name)}.`),
      paragraph(
        'Sua senha no ZENφ foi alterada e as sessões abertas foram encerradas. Se não foi você, redefina sua senha agora.',
      ),
    ]),
    text: plain([
      `Olá, ${name}.`,
      '',
      'Sua senha no ZENφ foi alterada e as sessões abertas foram encerradas.',
      'Se não foi você, redefina sua senha agora.',
    ]),
  };
}

export function accountDeleteConfirmTemplate(
  name: string,
  link: string,
): EmailTemplate {
  return {
    subject: 'Confirme a exclusão da sua conta ZENφ',
    html: layout([
      paragraph(`Olá, ${escapeHtml(name)}.`),
      paragraph(
        'Recebemos um pedido para excluir sua conta ZENφ. Se você confirmar, a conta entra em um prazo de 7 dias antes da exclusão definitiva. Para manter a conta, cancele até lá pelo link enviado por e-mail ou entrando na conta. Este link vale por 1 hora.',
      ),
      button('Confirmar exclusão', link),
      paragraph(
        'Se você não pediu a exclusão, ignore este e-mail. Sua conta continua ativa.',
      ),
    ]),
    text: plain([
      `Olá, ${name}.`,
      '',
      'Recebemos um pedido para excluir sua conta ZENφ.',
      'Se você confirmar, a conta entra em um prazo de 7 dias antes da exclusão definitiva.',
      'Para manter a conta, cancele até lá pelo link enviado por e-mail ou entrando na conta.',
      'Este link vale por 1 hora:',
      link,
      '',
      'Se você não pediu a exclusão, ignore este e-mail. Sua conta continua ativa.',
    ]),
  };
}

export function accountDeletionScheduledTemplate(
  name: string,
  scheduledForLabel: string,
  cancelLink: string,
): EmailTemplate {
  return {
    subject: 'Sua conta será excluída em 7 dias',
    html: layout([
      paragraph(`Olá, ${escapeHtml(name)}.`),
      paragraph(
        `A exclusão da sua conta ZENφ foi confirmada. Ela será excluída em <strong>${escapeHtml(
          scheduledForLabel,
        )}</strong>, salvo se você cancelar antes.`,
      ),
      paragraph(
        'Enquanto isso, sua conta continua acessível. Para cancelar a exclusão, use o botão abaixo ou entre na sua conta:',
      ),
      button('Cancelar exclusão', cancelLink),
      paragraph(
        'Se o botão não funcionar, copie e cole o endereço abaixo no navegador:<br /><span style="word-break:break-all;color:#555;">' +
          escapeHtml(cancelLink) +
          '</span>',
      ),
    ]),
    text: plain([
      `Olá, ${name}.`,
      '',
      `A exclusão da sua conta ZENφ foi confirmada para ${scheduledForLabel}.`,
      'Enquanto isso, sua conta continua acessível.',
      'Para cancelar a exclusão, entre na sua conta ou acesse:',
      cancelLink,
    ]),
  };
}

export function accountDeletionCanceledTemplate(name: string): EmailTemplate {
  return {
    subject: 'Exclusão da conta cancelada',
    html: layout([
      paragraph(`Olá, ${escapeHtml(name)}.`),
      paragraph(
        'A exclusão da sua conta ZENφ foi cancelada. Sua conta continua ativa e nenhum dado foi apagado.',
      ),
    ]),
    text: plain([
      `Olá, ${name}.`,
      '',
      'A exclusão da sua conta ZENφ foi cancelada.',
      'Sua conta continua ativa e nenhum dado foi apagado.',
    ]),
  };
}

export function accountDeletedTemplate(name: string): EmailTemplate {
  return {
    subject: 'Sua conta ZENφ foi excluída',
    html: layout([
      paragraph(`Olá, ${escapeHtml(name)}.`),
      paragraph(
        'Sua conta ZENφ e os dados ligados a ela foram excluídos. Mantemos apenas um registro mínimo de auditoria, sem dados pessoais.',
      ),
    ]),
    text: plain([
      `Olá, ${name}.`,
      '',
      'Sua conta ZENφ e os dados ligados a ela foram excluídos.',
      'Mantemos apenas um registro mínimo de auditoria, sem dados pessoais.',
    ]),
  };
}

export function orderPaidTemplate(
  name: string,
  code: string,
  totalLabel: string,
  orderLink: string,
): EmailTemplate {
  const subject = `Pagamento aprovado · ${code}`;
  const safeCode = escapeHtml(code);
  const safeTotal = escapeHtml(totalLabel);

  return {
    subject,
    html: layout([
      paragraph(`Olá, ${escapeHtml(name)}.`),
      paragraph(
        `O pagamento do seu pedido <strong>${safeCode}</strong> foi aprovado. Total: <strong>${safeTotal}</strong>.`,
      ),
      paragraph(
        'Agora é só acompanhar o pedido pela sua conta. Avisaremos quando ele for enviado e entregue.',
      ),
      button('Acompanhar pedido', orderLink),
    ]),
    text: plain([
      `Olá, ${name}.`,
      '',
      `O pagamento do seu pedido ${code} foi aprovado.`,
      `Total: ${totalLabel}.`,
      'Agora é só acompanhar o pedido pela sua conta.',
      'Avisaremos quando ele for enviado e entregue:',
      orderLink,
    ]),
  };
}

export function orderDeliveredTemplate(
  name: string,
  code: string,
  orderLink: string,
): EmailTemplate {
  const subject = `Seu pedido foi entregue · ${code}`;
  const safeCode = escapeHtml(code);

  return {
    subject,
    html: layout([
      paragraph(`Olá, ${escapeHtml(name)}.`),
      paragraph(
        `O pedido <strong>${safeCode}</strong> foi entregue. Obrigado pela compra.`,
      ),
      paragraph(
        'Acesse a página do pedido para confirmar o recebimento e avaliar os produtos.',
      ),
      button('Ver pedido', orderLink),
    ]),
    text: plain([
      `Olá, ${name}.`,
      '',
      `O pedido ${code} foi entregue. Obrigado pela compra.`,
      'Acesse a página do pedido para confirmar o recebimento e avaliar os produtos:',
      orderLink,
    ]),
  };
}

export function returnApprovedTemplate(
  name: string,
  orderCode: string,
  amountLabel: string,
  orderLink: string,
): EmailTemplate {
  const safeCode = escapeHtml(orderCode);
  const safeAmount = escapeHtml(amountLabel);

  return {
    subject: `Reembolso aprovado · ${orderCode}`,
    html: layout([
      paragraph(`Olá, ${escapeHtml(name)}.`),
      paragraph(
        `A solicitação de devolução/reembolso do pedido <strong>${safeCode}</strong> foi aprovada. Valor do reembolso: <strong>${safeAmount}</strong>.`,
      ),
      paragraph(
        'O reembolso será processado pelo meio de pagamento original. Acompanhe o status pela página do pedido.',
      ),
      button('Acompanhar pedido', orderLink),
    ]),
    text: plain([
      `Olá, ${name}.`,
      '',
      `A solicitação de devolução/reembolso do pedido ${orderCode} foi aprovada.`,
      `Valor do reembolso: ${amountLabel}.`,
      'O reembolso será processado pelo meio de pagamento original.',
      'Acompanhe o status pela página do pedido:',
      orderLink,
    ]),
  };
}

export function returnRejectedTemplate(
  name: string,
  orderCode: string,
  reason: string,
  orderLink: string,
): EmailTemplate {
  const safeCode = escapeHtml(orderCode);
  const safeReason = escapeHtml(reason.trim() || 'Motivo não informado.');

  return {
    subject: `Solicitação de devolução recusada · ${orderCode}`,
    html: layout([
      paragraph(`Olá, ${escapeHtml(name)}.`),
      paragraph(
        `A solicitação de devolução/reembolso do pedido <strong>${safeCode}</strong> foi recusada. Motivo: ${safeReason}`,
      ),
      paragraph(
        'Se quiser contestar, responda pelo chat do pedido ou acesse a página do pedido.',
      ),
      button('Ver pedido', orderLink),
    ]),
    text: plain([
      `Olá, ${name}.`,
      '',
      `A solicitação de devolução/reembolso do pedido ${orderCode} foi recusada.`,
      `Motivo: ${reason.trim() || 'Motivo não informado.'}`,
      'Se quiser contestar, responda pelo chat do pedido ou acesse a página do pedido:',
      orderLink,
    ]),
  };
}

export function newsletterProductTemplate(
  productName: string,
  priceLabel: string,
  productLink: string,
  unsubscribeLink: string,
): EmailTemplate {
  const safeName = escapeHtml(productName);
  const safePrice = escapeHtml(priceLabel);
  const subject = `Novidade no ZENφ: ${productName}`;
  const footer =
    'Você recebe este e-mail porque está inscrito na newsletter da ZENφ.';

  return {
    subject,
    html: layout(
      [
        paragraph('Tem lançamento no ZENφ.'),
        paragraph(
          `<strong>${safeName}</strong> acabou de chegar por <strong>${safePrice}</strong>.`,
        ),
        button('Ver produto', productLink),
        paragraph(
          `<span style="font-size:12px;color:#777;">Não quer mais receber estes e-mails? <a href="${escapeHtml(unsubscribeLink)}" style="color:#555;">Descadastrar-se</a>.</span>`,
        ),
      ],
      footer,
    ),
    text: plain([
      'Tem lançamento no ZENφ.',
      '',
      `${productName} acabou de chegar por ${priceLabel}.`,
      productLink,
      '',
      `Para descadastrar da newsletter: ${unsubscribeLink}`,
    ]),
  };
}

export function newsletterCouponTemplate(
  code: string,
  discountLabel: string,
  minOrderLabel: string | null,
  expiresLabel: string | null,
  shopLink: string,
  unsubscribeLink: string,
): EmailTemplate {
  const safeCode = escapeHtml(code);
  const subject = `Cupom ZENφ: ${code}`;
  const footer =
    'Você recebe este e-mail porque está inscrito na newsletter da ZENφ.';
  const conditions = [
    `Desconto: ${escapeHtml(discountLabel)}.`,
    ...(minOrderLabel
      ? [`Valor mínimo de compra: ${escapeHtml(minOrderLabel)}.`]
      : []),
    ...(expiresLabel ? [`Válido até ${escapeHtml(expiresLabel)}.`] : []),
  ];

  return {
    subject,
    html: layout(
      [
        paragraph('Tem cupom novo para a sua próxima compra.'),
        paragraph(
          `<strong style="display:inline-block;font-size:22px;letter-spacing:0.12em;padding:10px 16px;border:1px dashed #111;border-radius:8px;">${safeCode}</strong>`,
        ),
        paragraph(conditions.join('<br />')),
        button('Comprar agora', shopLink),
        paragraph(
          `<span style="font-size:12px;color:#777;">Não quer mais receber estes e-mails? <a href="${escapeHtml(unsubscribeLink)}" style="color:#555;">Descadastrar-se</a>.</span>`,
        ),
      ],
      footer,
    ),
    text: plain([
      'Tem cupom novo para a sua próxima compra.',
      '',
      `Cupom: ${code}`,
      ...conditions.map((item) => item.replace(/<[^>]+>/g, '')),
      shopLink,
      '',
      `Para descadastrar da newsletter: ${unsubscribeLink}`,
    ]),
  };
}

export function backInStockTemplate(
  productName: string,
  priceLabel: string,
  productLink: string,
): EmailTemplate {
  const safeName = escapeHtml(productName);
  const safePrice = escapeHtml(priceLabel);
  const subject = `Voltou ao estoque: ${productName}`;

  return {
    subject,
    html: layout(
      [
        paragraph(`Boas notícias: <strong>${safeName}</strong> voltou ao estoque.`),
        paragraph(`Preço atual: <strong>${safePrice}</strong>.`),
        button('Garantir o meu', productLink),
      ],
      'Você pediu para ser avisado quando este produto voltasse ao estoque.',
    ),
    text: plain([
      `Boas notícias: ${productName} voltou ao estoque.`,
      `Preço atual: ${priceLabel}.`,
      productLink,
      '',
      'Você pediu para ser avisado quando este produto voltasse ao estoque.',
    ]),
  };
}

export function accountDeletionBlockedTemplate(name: string): EmailTemplate {
  return {
    subject: 'Exclusão da conta não foi concluída',
    html: layout([
      paragraph(`Olá, ${escapeHtml(name)}.`),
      paragraph(
        'Sua conta ZENφ tem pedidos em aberto, por isso a exclusão agendada foi cancelada. Resolva os pedidos e solicite a exclusão de novo.',
      ),
    ]),
    text: plain([
      `Olá, ${name}.`,
      '',
      'Sua conta ZENφ tem pedidos em aberto, por isso a exclusão agendada foi cancelada.',
      'Resolva os pedidos e solicite a exclusão de novo.',
    ]),
  };
}
