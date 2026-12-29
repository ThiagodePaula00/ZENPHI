import type { Metadata } from "next";
import Link from "next/link";

import { InfoNav, InfoSection } from "../../components/InfoPage";
import ServicePage from "../../components/ServicePage";

export const metadata: Metadata = {
  title: "Suporte",
  description:
    "Central de ajuda da ZENϕ: atendimento, dúvidas frequentes, entregas, pagamento, trocas e assistente de compras.",
};

const sections = [
  { id: "fale-conosco", label: "Fale conosco" },
  { id: "duvidas", label: "Dúvidas frequentes" },
  { id: "entregas", label: "Entregas e frete" },
  { id: "pagamento", label: "Pagamento e cupons" },
  { id: "trocas", label: "Trocas e devoluções" },
  { id: "assistente", label: "Assistente de compras" },
  { id: "conta", label: "Conta e segurança" },
];

const faq = [
  {
    question: "Como escolho o tamanho certo?",
    answer:
      "Cada produto mostra os tamanhos disponíveis para a cor selecionada e traz uma descrição do caimento. Se ficar em dúvida entre dois tamanhos, fale com o suporte ou pergunte ao assistente antes de concluir o pedido.",
  },
  {
    question: "Por que um tamanho ou uma cor não aparece?",
    answer:
      "As opções são exibidas a partir do estoque real de cada variação. Quando a combinação de cor e tamanho zera, ela some da página do produto. O estoque só é reservado depois que o pedido é criado no checkout.",
  },
  {
    question: "Como acompanho meu pedido?",
    answer:
      "Acesse “Meus pedidos” na sua conta para ver o código, o valor, os itens e o andamento. Os status possíveis são aguardando pagamento, pagamento aprovado, em processamento, enviado, entregue, cancelado e pagamento recusado. Dúvidas sobre um pedido específico podem ser enviadas pelo chat dele.",
  },
  {
    question: "Posso alterar ou cancelar um pedido?",
    answer:
      "Enquanto o pedido ainda não foi enviado, fale pelo chat do pedido para solicitar alteração ou cancelamento. Se ele já tiver sido enviado, o caminho é pedir a devolução após a entrega. Pedidos cancelados antes do envio não são cobrados.",
  },
  {
    question: "Como uso um cupom?",
    answer:
      "Informe o código no checkout antes de concluir o pedido. Cada pedido aceita um cupom, e as regras de valor mínimo, prazo e quantidade de usos são definidas em cada promoção. O desconto é calculado e validado no servidor; cupons não são cumulativos e não geram saldo.",
  },
  {
    question: "O assistente de IA faz o pedido ou cobra o pagamento?",
    answer:
      "Não. O assistente busca produtos, monta o carrinho, ajuda a conferir variações e mostra o status dos seus pedidos. Ele pode preparar o carrinho e abrir a tela de checkout, mas o pedido só é criado e o pagamento só é cobrado no checkout, com a sua confirmação.",
  },
  {
    question: "Como avalio um produto que comprei?",
    answer:
      "Depois que o pedido for marcado como entregue, aparece a opção de avaliar na página do pedido. A avaliação aceita nota, comentário e fotos opcionais. Você pode editar ou excluir a sua própria avaliação.",
  },
  {
    question: "O pagamento é seguro?",
    answer:
      "Em produção, dados de cartão são informados no ambiente do Mercado Pago e não passam pelo site; em demonstração, o pagamento é simulado e não há cobrança real. A loja não guarda o número completo do cartão e nunca pede senha, CVV ou código de verificação por chat ou e-mail.",
  },
];

const faqItemClass =
  "group rounded-xl border border-border bg-foreground/[0.02] px-4 py-3";
const faqSummaryClass =
  "flex cursor-pointer list-none items-center justify-between gap-4 text-left text-sm font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground [&::-webkit-details-marker]:hidden";
const faqPlusClass =
  "shrink-0 text-lg leading-none text-foreground-muted transition-transform group-open:rotate-45";

export default function SupportPage() {
  return (
    <ServicePage title="Suporte" caption="Central de ajuda" align="start">
      <div className="space-y-10">
        <InfoNav links={sections} label="Seções do suporte" />

        <InfoSection id="fale-conosco" title="Fale conosco">
          <p>
            Para tratar de um pedido específico, use o chat do pedido em{" "}
            <Link href="/pedidos">Meus pedidos</Link>. Ele mantém o histórico da
            conversa junto aos detalhes do pedido e é o canal mais rápido para
            combinar entrega, alteração ou devolução.
          </p>
          <p>
            Para dúvidas gerais, escreva para{" "}
            <a href="mailto:suporte@zenphi.example">suporte@zenphi.example</a>.
            O atendimento fictício funciona em dias úteis, das 9h às 18h
            (horário de Brasília), com resposta em até um dia útil.
          </p>
          <p>
            Nunca envie senha, código de verificação, CVV ou número completo de
            cartão por e-mail ou chat. A ZENϕ não solicita esses dados fora das
            telas próprias de login e pagamento.
          </p>
        </InfoSection>

        <InfoSection id="duvidas" title="Dúvidas frequentes">
          <div className="space-y-2.5">
            {faq.map((item) => (
              <details key={item.question} className={faqItemClass}>
                <summary className={faqSummaryClass}>
                  <span>{item.question}</span>
                  <span className={faqPlusClass} aria-hidden="true">
                    +
                  </span>
                </summary>
                <p className="mt-3 border-t border-border pt-3 text-sm leading-7 text-foreground-muted">
                  {item.answer}
                </p>
              </details>
            ))}
          </div>
        </InfoSection>

        <InfoSection id="entregas" title="Entregas e frete">
          <p>
            O checkout desta loja não pede endereço. Depois que o pagamento é
            aprovado, a entrega é combinada com a loja pelo chat do pedido, onde
            confirmamos endereço, frete e prazo antes do envio.
          </p>
          <ul>
            <li>
              A loja fictícia envia para todo o Brasil. Compras acima de R$ 299
              têm frete grátis; abaixo desse valor, o frete é combinado no chat
              do pedido antes do envio.
            </li>
            <li>
              O pedido entra em processamento após o pagamento aprovado e é
              postado em até dois dias úteis, salvo imprevistos. O código de
              rastreio é informado no chat do pedido.
            </li>
            <li>
              O status avança conforme a loja atualiza o pedido: pago, em
              processamento, enviado e entregue. Não há integração automática de
              transportadora nesta demonstração.
            </li>
            <li>
              Confira o endereço no chat antes do envio. Depois de postado, o
              endereço não pode ser alterado; endereço incorreto ou ausência no
              recebimento deve ser tratada pelo suporte.
            </li>
            <li>
              Se o pedido não chegar ou chegar avariado, fale pelo chat do
              pedido ou pelo e-mail de suporte para combinar reenvio,
              devolução ou reembolso.
            </li>
          </ul>
        </InfoSection>

        <InfoSection id="pagamento" title="Pagamento e cupons">
          <p>
            O checkout aceita cartão de crédito, Pix e boleto. O total é
            recalculado no servidor com os preços atuais, o cupom aplicado e o
            estoque disponível.
          </p>
          <ul>
            <li>
              <strong>Cartão de crédito:</strong> em produção, o cartão é
              informado no ambiente do Mercado Pago e a aprovação é imediata.
              Na demonstração, o pagamento é simulado e não há cobrança real.
            </li>
            <li>
              <strong>Pix:</strong> o código é gerado na página do pedido e a
              confirmação ocorre após o pagamento. Na demonstração, um código de
              teste é gerado.
            </li>
            <li>
              <strong>Boleto:</strong> a compensação pode levar até dois dias
              úteis. Na demonstração, um boleto de teste é gerado.
            </li>
            <li>
              O pedido aguarda pagamento e reserva o estoque por 15 minutos.
              Depois desse prazo, pode ser cancelado automaticamente.
            </li>
            <li>
              Cada pedido aceita um cupom, com regras próprias de valor mínimo,
              validade e limite de usos. O desconto não é cumulativo e não
              gera crédito.
            </li>
          </ul>
          <p>
            A loja não guarda o número completo do cartão, o CVV nem a senha da
            sua conta. Veja mais em{" "}
            <Link href="/privacidade">Política de privacidade</Link>.
          </p>
        </InfoSection>

        <InfoSection id="trocas" title="Trocas e devoluções">
          <p>
            Você pode pedir desistência ou ajuste em até 30 dias corridos após
            a entrega, ou relatar defeito a qualquer momento dentro desse
            mesmo prazo. O pedido de devolução é feito na página do pedido.
          </p>
          <ul>
            <li>
              <strong>Desistência ou ajuste:</strong> escolha o motivo, os itens
              e as quantidades. A postagem deve ser feita em até sete dias
              corridos após a aprovação; se o prazo expirar, a solicitação é
              encerrada.
            </li>
            <li>
              <strong>Defeito ou problema:</strong> descreva o problema com pelo
              menos 10 caracteres e envie de uma a quatro fotos (JPEG, PNG ou
              WebP, até 5 MB por foto). A loja analisa as imagens antes de
              aprovar.
            </li>
            <li>
              O reembolso considera o valor efetivamente pago pelos itens,
              incluindo o rateio de descontos do pedido, e é processado após a
              conferência.
            </li>
            <li>
              O endereço de postagem aparece na página do pedido. Na
              demonstração ele é fictício (Rua Zenphi, 1618) e serve apenas para
              ilustrar o fluxo.
            </li>
            <li>
              Se a devolução for recusada, o motivo aparece no pedido e você
              pode falar com o suporte ou contestar pelos canais de atendimento.
            </li>
          </ul>
        </InfoSection>

        <InfoSection id="assistente" title="Assistente de compras">
          <p>
            O assistente é uma ferramenta de compras dentro da loja. Ele exige
            login, consulta o catálogo, ajuda a montar o carrinho, abre a tela
            de checkout e consulta o status dos seus pedidos. Ele não cria
            pedidos, não cobra pagamentos e não substitui o checkout.
          </p>
          <p>
            Para evitar abuso e controlar custos, há limites de uso: até 15
            mensagens por conversa, tetos por minuto e por dia, e mensagens de
            até 250 caracteres. Pedidos fora do escopo da loja são recusados.
            As conversas ficam salvas no seu dispositivo e no servidor por até
            24 horas; você pode excluir uma conversa pelo próprio histórico do
            assistente.
          </p>
          <p>
            Não compartilhe senha, dados de cartão, documentos ou informações
            sensíveis com o assistente. As mensagens são processadas por um
            provedor de IA para gerar a resposta. Veja os detalhes em{" "}
            <Link href="/privacidade#dados">Privacidade</Link> e{" "}
            <Link href="/termos#assistente">Termos de uso</Link>.
          </p>
        </InfoSection>

        <InfoSection id="conta" title="Conta e segurança">
          <ul>
            <li>
              Crie sua conta em <Link href="/entrar">Entrar</Link>. O cadastro
              pede nome, e-mail e senha com pelo menos 8 caracteres, letras
              maiúsculas e minúsculas, número e caractere especial.
            </li>
            <li>
              A ZENϕ envia um link de verificação de e-mail. Se não encontrar,
              confira a pasta de spam. A redefinição de senha também acontece
              por link de uso único enviado ao e-mail cadastrado.
            </li>
            <li>
              Use uma senha exclusiva desta loja e saia da conta em
              dispositivos compartilhados. A sessão usa um cookie de renovação
              protegido e o token de acesso fica apenas na memória do
              navegador.
            </li>
            <li>
              Para excluir a conta, vá em “Minha conta” e escolha “Excluir
              conta”. É preciso confirmar a senha, não pode haver pedidos em
              aberto e a exclusão é agendada com prazo de 7 dias, podendo ser
              cancelada pelo login ou pelo link enviado por e-mail.
            </li>
            <li>
              Para assuntos de privacidade, escreva para{" "}
              <a href="mailto:privacidade@zenphi.example">
                privacidade@zenphi.example
              </a>
              .
            </li>
          </ul>
        </InfoSection>
      </div>
    </ServicePage>
  );
}
