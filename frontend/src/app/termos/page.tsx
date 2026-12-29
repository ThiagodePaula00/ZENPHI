import type { Metadata } from "next";
import Link from "next/link";

import { InfoNav, InfoSection } from "../../components/InfoPage";
import ServicePage from "../../components/ServicePage";

export const metadata: Metadata = {
  title: "Termos de uso",
  description:
    "Regras de uso da ZENϕ: conta, pedidos, pagamento, entrega, trocas, avaliações e assistente de compras.",
};

const sections = [
  { id: "aceite", label: "Aceite e escopo" },
  { id: "conta", label: "Conta e segurança" },
  { id: "pedidos", label: "Pedidos e pagamento" },
  { id: "entrega", label: "Entrega e frete" },
  { id: "trocas", label: "Trocas e devoluções" },
  { id: "avaliacoes", label: "Avaliações" },
  { id: "assistente", label: "Assistente de IA" },
  { id: "propriedade", label: "Propriedade intelectual" },
  { id: "cancelamento", label: "Cancelamento" },
  { id: "responsabilidade", label: "Responsabilidade" },
  { id: "foro", label: "Lei aplicável e contato" },
];

export default function TermsPage() {
  return (
    <ServicePage
      title="Termos de uso"
      caption="Regras da loja e do assistente"
      align="start"
    >
      <div className="space-y-10">
        <p className="text-[0.65rem] uppercase tracking-[0.14em] text-foreground-muted">
          Última atualização fictícia: 29 de dezembro de 2026
        </p>

        <InfoNav links={sections} label="Seções dos termos de uso" />

        <InfoSection id="aceite" title="Aceite e escopo">
          <p>
            Estes termos valem para o site, a conta, os pedidos, as avaliações,
            a newsletter e o assistente de compras da ZENϕ, uma loja fictícia
            criada para demonstração técnica. Ao usar o site ou criar uma
            conta, você declara que leu e aceita estas regras.
          </p>
          <p>
            É necessário ter 18 anos ou mais, ou estar acompanhado de um
            responsável legal, para comprar. Se não concordar com algum ponto,
            não use os recursos correspondentes.
          </p>
          <p>
            O ambiente de demonstração pode usar pagamento simulado, sem
            cobrança real. Nenhum pedido desta loja fictícia gera obrigação
            comercial real.
          </p>
        </InfoSection>

        <InfoSection id="conta" title="Conta e segurança">
          <ul>
            <li>
              Cadastre informações verdadeiras e mantenha o e-mail atualizado.
              Há uma conta por e-mail.
            </li>
            <li>
              A senha é pessoal e intransferível. Você é responsável por manter
              o acesso seguro e por avisar o suporte em caso de suspeita de uso
              indevido.
            </li>
            <li>
              A loja envia um link de verificação de e-mail e pode exigir
              confirmação de senha para alterações sensíveis, como troca de
              e-mail e exclusão da conta. A confirmação do e-mail é obrigatória
              para finalizar uma compra e para usar o assistente de compras.
            </li>
            <li>
              Podemos suspender ou encerrar contas usadas para fraude, abuso,
              tentativa de invasão, automação não autorizada ou violação
              destes termos.
            </li>
            <li>
              A exclusão da conta está descrita na seção de cancelamento e na{" "}
              <Link href="/privacidade">Política de privacidade</Link>.
            </li>
          </ul>
        </InfoSection>

        <InfoSection id="pedidos" title="Pedidos, preços e pagamento">
          <ul>
            <li>
              Produtos e variações dependem do estoque disponível. A inclusão no
              carrinho não garante reserva; o estoque é reservado quando o
              pedido é criado no checkout.
            </li>
            <li>
              Preços são exibidos em reais (BRL). O total, o desconto e o frete
              aplicável são calculados no servidor no momento do checkout.
            </li>
            <li>
              O pedido só existe depois de concluído o checkout. O assistente
              de IA pode orientar e montar o carrinho, mas não cria pedidos nem
              processa pagamentos.
            </li>
            <li>
              O pedido aguarda pagamento e reserva o estoque por 15 minutos;
              após esse prazo pode ser cancelado automaticamente.
            </li>
            <li>
              Aceitamos cartão de crédito, Pix e boleto. Em produção, o cartão
              é informado no Mercado Pago; na demonstração, o pagamento é
              simulado. O número completo do cartão e o CVV não são guardados
              pela loja.
            </li>
            <li>
              Cupons têm regras próprias de valor mínimo, validade e limite de
              usos, são limitados a um por pedido, não são cumulativos e não
              geram saldo.
            </li>
            <li>
              Podemos cancelar pedidos com erro evidente de preço, falta de
              estoque ou suspeita de fraude, com reembolso integral do valor
              pago.
            </li>
          </ul>
        </InfoSection>

        <InfoSection id="entrega" title="Entrega e frete">
          <p>
            O checkout não possui campo de endereço. Depois do pagamento
            aprovado, a entrega é combinada no chat do pedido, onde são
            confirmados endereço, modalidade de frete e prazo.
          </p>
          <ul>
            <li>
              A loja fictícia envia para todo o Brasil. Compras acima de R$ 299
              têm frete grátis; abaixo desse valor, o frete é combinado antes
              do envio.
            </li>
            <li>
              O pedido é postado em até dois dias úteis após a aprovação do
              pagamento, salvo imprevistos, e o código de rastreio é informado
              no chat do pedido.
            </li>
            <li>
              O status do pedido é atualizado pela loja (pago, em processamento,
              enviado, entregue). A demonstração não integra transportadoras
              automaticamente.
            </li>
            <li>
              Informe o endereço correto antes do envio. Depois de postado, o
              endereço não pode ser alterado. Em caso de endereço incorreto,
              ausência no recebimento ou extravio, fale com o suporte para
              combinar a solução.
            </li>
            <li>
              Os prazos e a política de entrega são fictícios e não geram
              direito real contra a loja.
            </li>
          </ul>
        </InfoSection>

        <InfoSection id="trocas" title="Trocas, devoluções e reembolsos">
          <ul>
            <li>
              O prazo para pedir desistência ou ajuste é de 30 dias corridos
              após a entrega. Defeitos ou problemas devem ser relatados dentro
              desse mesmo prazo, pela página do pedido.
            </li>
            <li>
              Na desistência, a postagem deve ocorrer em até sete dias corridos
              após a aprovação. Se o prazo expirar, a solicitação é encerrada.
            </li>
            <li>
              Para defeito, descreva o problema com pelo menos 10 caracteres e
              envie de uma a quatro fotos em JPEG, PNG ou WebP, com até 5 MB
              cada. A aprovação depende da análise.
            </li>
            <li>
              O reembolso considera o valor pago pelos itens selecionados,
              incluindo o rateio de descontos do pedido, e é processado após a
              conferência do produto devolvido.
            </li>
            <li>
              Se a devolução for recusada, o motivo fica registrado no pedido e
              pode ser contestado pelo suporte.
            </li>
            <li>
              O endereço de postagem exibido no pedido é fictício (Rua Zenphi,
              1618) e serve apenas à demonstração.
            </li>
            <li>
              Os prazos e condições desta seção são ilustrativos; os direitos
              obrigatórios do consumidor permanecem preservados.
            </li>
          </ul>
        </InfoSection>

        <InfoSection id="avaliacoes" title="Avaliações e conteúdo enviado">
          <ul>
            <li>
              Só é possível avaliar um produto depois que o pedido
              correspondente for marcado como entregue.
            </li>
            <li>
              Você é responsável pelo texto e pelas fotos que enviar. Não
              publique conteúdo ofensivo, ilegal, falso, discriminatório, de
              terceiros ou que viole direitos autorais e de imagem.
            </li>
            <li>
              Ao enviar uma avaliação, você concede à ZENϕ permissão não
              exclusiva para exibi-la na loja e em materiais de divulgação
              relacionados ao produto, mantendo a autoria.
            </li>
            <li>
              A loja pode moderar, ocultar ou remover avaliações que violem
              estes termos ou que não tenham relação com o produto. Você pode
              editar ou excluir a sua própria avaliação.
            </li>
          </ul>
        </InfoSection>

        <InfoSection id="assistente" title="Assistente de compras (IA)">
          <ul>
            <li>
              O assistente exige login e e-mail verificado, e funciona apenas
              como apoio a compras na loja: busca produtos, edita o carrinho,
              consulta status de pedidos e prepara a abertura do checkout.
            </li>
            <li>
              Ele não cria pedidos, não cobra pagamentos, não altera preços e
              não substitui o checkout nem o atendimento humano.
            </li>
            <li>
              Há limites para evitar abuso e custo excessivo: até 15 mensagens
              por conversa, tetos por minuto e por dia, mensagens de até 250
              caracteres e recusa de assuntos fora do escopo da loja.
            </li>
            <li>
              As mensagens e o histórico recente são enviados ao provedor de IA
              para gerar a resposta; o histórico no servidor fica por até 24
              horas e pode ser excluído pela própria conversa.
            </li>
            <li>
              Não envie senha, número de cartão, CVV, documentos ou dados
              sensíveis ao assistente. O assistente não precisa desses dados.
            </li>
            <li>
              Respostas de IA podem conter erros ou omitir informações. Preço,
              estoque, prazo e disponibilidade válidos são os exibidos na
              página do produto e no checkout.
            </li>
            <li>
              A loja pode ajustar o escopo, os limites e o modelo usado a
              qualquer momento, conforme a evolução do projeto.
            </li>
          </ul>
        </InfoSection>

        <InfoSection id="propriedade" title="Propriedade intelectual">
          <p>
            A marca ZENϕ, o logotipo, o layout, os textos e as imagens do
            catálogo e da Home deste projeto — incluindo as imagens próprias
            distribuídas na seed — pertencem ao projeto ou são livres para uso
            na demonstração. Não é permitido copiar, revender ou explorar
            comercialmente esse material sem autorização.
          </p>
          <p>
            Conteúdo enviado por você, como avaliações e fotos, continua sendo
            seu, com a licença limitada de exibição descrita na seção de
            avaliações. Os demais textos e códigos de terceiros seguem suas
            próprias licenças.
          </p>
        </InfoSection>

        <InfoSection id="cancelamento" title="Cancelamento de pedido e de conta">
          <ul>
            <li>
              Um pedido pode ser cancelado antes do envio pelo chat do pedido
              ou pelo suporte. Pedidos cancelados antes do envio não são
              cobrados; pagamentos já aprovados são reembolsados.
            </li>
            <li>
              A conta pode ser excluída em “Minha conta”. A solicitação exige a
              senha, é confirmada por e-mail e não é aceita enquanto houver
              pedidos em aberto.
            </li>
            <li>
              A exclusão é agendada com 7 dias de carência e pode ser cancelada
              pelo login ou pelo link enviado por e-mail. Depois do prazo, os
              dados da conta são removidos e os eventos de auditoria ficam sem
              dados pessoais diretos.
            </li>
            <li>
              A newsletter pode ser cancelada a qualquer momento pelo link do
              e-mail ou pela página de descadastro.
            </li>
          </ul>
        </InfoSection>

        <InfoSection id="responsabilidade" title="Responsabilidade e suporte">
          <p>
            Você se compromete a usar o site de forma lícita, fornecer
            informações corretas e não tentar burlar limites de uso, explorar
            falhas, automatizar compras ou acessar contas de terceiros.
          </p>
          <p>
            A ZENϕ não se responsabiliza por links externos, por indisponibilidade
            temporária da demonstração, por dados incorretos informados pelo
            usuário ou por decisões tomadas com base apenas em respostas do
            assistente de IA. Nada nestes termos afasta direitos obrigatórios
            do consumidor previstos na legislação brasileira.
          </p>
          <p>
            Para suporte, use o chat do pedido, a{" "}
            <Link href="/suporte">Central de ajuda</Link> ou escreva para{" "}
            <a href="mailto:suporte@zenphi.example">suporte@zenphi.example</a>.
            Para privacidade, escreva para{" "}
            <a href="mailto:privacidade@zenphi.example">
              privacidade@zenphi.example
            </a>
            .
          </p>
        </InfoSection>

        <InfoSection id="foro" title="Lei aplicável e contato">
          <p>
            Estes termos são regidos pelas leis da República Federativa do
            Brasil. Fica eleito o foro fictício da comarca de São Paulo/SP para
            dirimir controvérsias, sem prejuízo do foro do domicílio do
            consumidor quando a lei assim exigir.
          </p>
          <p>
            Dúvidas sobre estes termos podem ser enviadas para{" "}
            <a href="mailto:suporte@zenphi.example">suporte@zenphi.example</a>.
            Consulte também a <Link href="/privacidade">Política de privacidade</Link>.
            Alterações relevantes podem ser comunicadas por e-mail ou aviso no
            site, com a data de atualização indicada no topo.
          </p>
        </InfoSection>
      </div>
    </ServicePage>
  );
}
