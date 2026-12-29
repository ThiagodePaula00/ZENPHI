import type { Metadata } from "next";
import Link from "next/link";

import { InfoNav, InfoSection } from "../../components/InfoPage";
import ServicePage from "../../components/ServicePage";

export const metadata: Metadata = {
  title: "Política de privacidade",
  description:
    "Como a ZENϕ coleta, usa, compartilha e protege dados pessoais, incluindo cookies, pedidos, avaliações e o assistente de compras.",
};

const sections = [
  { id: "visao-geral", label: "Visão geral" },
  { id: "dados", label: "Dados coletados" },
  { id: "uso", label: "Como usamos" },
  { id: "compartilhamento", label: "Compartilhamento" },
  { id: "cookies", label: "Cookies" },
  { id: "retencao", label: "Retenção" },
  { id: "direitos", label: "Seus direitos" },
  { id: "seguranca", label: "Segurança" },
  { id: "contato", label: "Contato e mudanças" },
];

export default function PrivacyPage() {
  return (
    <ServicePage
      title="Política de privacidade"
      caption="Dados, cookies e seus direitos"
      align="start"
    >
      <div className="space-y-10">
        <p className="text-[0.65rem] uppercase tracking-[0.14em] text-foreground-muted">
          Última atualização fictícia: 29 de dezembro de 2026
        </p>

        <InfoNav links={sections} label="Seções da política de privacidade" />

        <InfoSection id="visao-geral" title="Visão geral">
          <p>
            Esta política descreve como a ZENϕ, loja fictícia de vestuário
            usada como projeto de demonstração, trata dados pessoais no site,
            na conta, nos pedidos, nas avaliações, na newsletter e no
            assistente de compras. O texto se inspira na Lei Geral de Proteção
            de Dados Pessoais (Lei nº 13.709/2018), mas não substitui uma
            política real de uma empresa.
          </p>
          <p>
            Ao criar uma conta, comprar, avaliar um produto, assinar a
            newsletter ou usar o assistente, você concorda com as práticas
            descritas aqui. Se não concordar, não use os recursos que dependem
            desses dados.
          </p>
        </InfoSection>

        <InfoSection id="dados" title="Dados coletados">
          <ul>
            <li>
              <strong>Conta:</strong> nome, e-mail, senha armazenada apenas como
              hash Argon2id, foto de perfil opcional, status de verificação de
              e-mail e preferências de conta.
            </li>
            <li>
              <strong>Pedidos e atendimento:</strong> itens, variações de cor e
              tamanho, quantidades, valores, cupom aplicado, status do pedido,
              método e identificador da transação, mensagens do chat do pedido e
              dados de devolução (motivo, descrição, fotos e prazos). O número
              completo do cartão e o CVV não são armazenados.
            </li>
            <li>
              <strong>Conteúdo e preferências:</strong> avaliações, notas,
              comentários e fotos enviadas, produtos favoritos, itens do
              carrinho, inscrição na newsletter e cupons recebidos. O cookie de
              visitante guarda um identificador aleatório para a lista de
              produtos vistos recentemente.
            </li>
            <li>
              <strong>Assistente de compras:</strong> mensagens enviadas, até
              quatro mensagens recentes de histórico, identificador da conversa
              e contadores de limite. As respostas de ferramentas podem incluir
              dados de produtos, carrinho e pedidos da sua conta. O histórico
              fica no servidor por até 24 horas e cópias das conversas ficam no
              armazenamento local do seu navegador.
            </li>
            <li>
              <strong>Registros técnicos e de segurança:</strong> data e hora de
              acesso, rota, método, status, duração, endereço IP, tipo de evento
              de autenticação e IP armazenado com hash. Contadores de limite de
              uso usam identificadores derivados por HMAC.
            </li>
            <li>
              <strong>E-mails:</strong> endereço de destino, assunto, tipo de
              mensagem e dados necessários ao envio transacional (verificação,
              redefinição de senha, confirmação de pedido, devolução,
              exclusão de conta).
            </li>
          </ul>
          <p>
            Não pedimos dados sensíveis (saúde, biometria, religião, política
            etc.) e não solicitamos senha, CVV ou código de verificação pelo
            assistente, por chat ou por e-mail.
          </p>
        </InfoSection>

        <InfoSection id="uso" title="Como usamos os dados">
          <ul>
            <li>Criar e proteger a conta, autenticar sessões e recuperar o acesso;</li>
            <li>Processar pedidos, reservar estoque, registrar pagamentos e emitir comprovantes;</li>
            <li>Combinar entrega, frete e devoluções pelo chat do pedido e pelo suporte;</li>
            <li>Responder solicitações, conferir avaliações e moderar conteúdo;</li>
            <li>Enviar e-mails transacionais e, quando você se inscreve, newsletters e cupons;</li>
            <li>Operar o assistente de compras, calcular limites de uso e registrar falhas sem conteúdo de conversa;</li>
            <li>Prevenir fraude, abuso, ataques e uso indevido dos recursos;</li>
            <li>Cumprir obrigações legais e regulatórias aplicáveis à demonstração.</li>
          </ul>
          <p>
            As bases legais fictícias incluem a execução de contrato ou
            procedimentos preliminares, o legítimo interesse para segurança e
            prevenção a fraude, o consentimento para newsletter e o cumprimento
            de obrigação legal.
          </p>
        </InfoSection>

        <InfoSection id="compartilhamento" title="Compartilhamento">
          <p>
            A ZENϕ fictícia não vende dados pessoais e não usa dados de
            navegação para publicidade comportamental. O compartilhamento
            ocorre apenas com fornecedores necessários ao funcionamento:
          </p>
          <ul>
            <li>
              <strong>Google Gemini:</strong> recebe as mensagens do assistente,
              mensagens recentes do histórico e dados retornados pelas
              ferramentas (catálogo, carrinho e pedidos da conta) para gerar
              respostas. A chave de API fica no servidor; o assistente não pede
              senha, cartão, CVV ou CPF.
            </li>
            <li>
              <strong>Mercado Pago:</strong> processa pagamentos em produção. Na
              demonstração, o provedor simulado não envia dados a terceiros.
            </li>
            <li>
              <strong>Resend:</strong> envia e-mails transacionais e de
              newsletter para o endereço cadastrado.
            </li>
            <li>
              <strong>Armazenamento de imagens:</strong> quando configurado, um
              serviço compatível com S3/R2 guarda fotos de perfil, avaliações,
              devoluções e imagens do catálogo.
            </li>
            <li>
              <strong>Infraestrutura e autoridades:</strong> provedores de
              hospedagem e banco de dados, além de autoridades competentes
              quando houver obrigação legal.
            </li>
          </ul>
          <p>
            Alguns fornecedores podem processar dados fora do Brasil. Nesta
            demonstração, esse fluxo é ilustrativo e dependeria de cláusulas
            contratuais e mecanismos legais adequados.
          </p>
        </InfoSection>

        <InfoSection id="cookies" title="Cookies e armazenamento local">
          <p>
            Não usamos cookies de publicidade. Os cookies e armazenamentos
            abaixo sustentam sessão, segurança e funcionalidades:
          </p>
          <ul>
            <li>
              <strong>__Secure-zen_refresh</strong> (produção): cookie de
              renovação da sessão, com HttpOnly, Secure, SameSite=Lax e caminho
              /api/auth. Mantém você conectado e é removido no logout.
            </li>
            <li>
              <strong>__Host-zen_visitor</strong> (produção) ou{" "}
              <strong>zen_visitor</strong> (desenvolvimento): identificador
              aleatório de visitante usado para “Vistos recentemente”, com
              validade de 365 dias. Usuários conectados são identificados pelo
              próprio id da conta, sem o cookie.
            </li>
            <li>
              <strong>Armazenamento local:</strong> tema de exibição e
              conversas do assistente vinculadas ao id do usuário. O token de
              acesso não é gravado em localStorage.
            </li>
          </ul>
          <p>
            Você pode bloquear ou apagar cookies nas configurações do
            navegador. Isso pode encerrar a sessão e limpar “Vistos
            recentemente”. Limpar os dados do site remove as conversas locais
            do assistente; para apagar também o histórico no servidor, exclua a
            conversa no próprio widget.
          </p>
        </InfoSection>

        <InfoSection id="retencao" title="Retenção">
          <ul>
            <li>
              Dados da conta ficam ativos enquanto você mantiver a conta. Após
              confirmar a exclusão, há um prazo de 7 dias para cancelamento;
              depois disso, usuário, sessões, carrinho, favoritos e tokens são
              removidos.
            </li>
            <li>
              O token de acesso fica apenas na memória do navegador. Tokens de
              renovação e links de e-mail ficam no servidor apenas como hash,
              com validade curta (15 minutos para acesso, 7 dias para
              renovação, 1 hora para redefinição/exclusão e 24 horas para
              verificação de e-mail).
            </li>
            <li>
              O histórico do assistente no servidor expira em 24 horas;
              conversas excluídas por você são removidas imediatamente do
              servidor e do dispositivo.
            </li>
            <li>
              Dados de pedidos, devoluções, avaliações e newsletter ficam pelo
              tempo necessário às finalidades descritas ou até a exclusão da
              conta/solicitação, observados prazos legais fictícios.
            </li>
            <li>
              Eventos de auditoria de autenticação guardam apenas id do
              usuário, tipo de evento, IP com hash e data, sem dados pessoais
              diretos, e podem permanecer após a exclusão da conta.
            </li>
          </ul>
        </InfoSection>

        <InfoSection id="direitos" title="Seus direitos">
          <p>
            Você pode solicitar confirmação de tratamento, acesso, correção de
            dados incompletos ou desatualizados, anonimização, bloqueio ou
            eliminação de dados desnecessários, portabilidade, informação sobre
            compartilhamentos e revogação do consentimento.
          </p>
          <ul>
            <li>
              Nome, e-mail e foto de perfil podem ser alterados em{" "}
              <Link href="/entrar">Minha conta</Link>.
            </li>
            <li>
              A exclusão da conta é solicitada em “Minha conta”, com confirmação
              de senha e e-mail; pedidos em aberto bloqueiam a solicitação.
            </li>
            <li>
              A newsletter pode ser cancelada pelo link presente nos e-mails ou
              pela página <Link href="/descadastrar-newsletter">Descadastrar</Link>.
            </li>
            <li>
              Para outros pedidos, escreva para{" "}
              <a href="mailto:privacidade@zenphi.example">
                privacidade@zenphi.example
              </a>. A resposta fictícia ocorre em até 15 dias, após conferência
              de identidade.
            </li>
          </ul>
          <p>
            Você também pode reclamar à Autoridade Nacional de Proteção de
            Dados (ANPD), conforme a legislação aplicável.
          </p>
        </InfoSection>

        <InfoSection id="seguranca" title="Segurança">
          <ul>
            <li>Senhas protegidas com Argon2id e política mínima de complexidade;</li>
            <li>Tokens de renovação e links de e-mail armazenados apenas como hash, com rotação e detecção de reuso;</li>
            <li>Cookie de renovação HttpOnly/Secure e token de acesso mantido apenas em memória;</li>
            <li>Validação de Origin em mutações, CORS restrito e cabeçalhos de segurança no Next;</li>
            <li>Limites de uso por IP, por conta e por sessão, com bloqueio fail-closed quando o Redis falha;</li>
            <li>Uploads reencodados para WebP com remoção de EXIF/GPS e limites de tamanho e dimensão;</li>
            <li>Assistente com filtro estático, classificador de escopo, ferramentas com validação e limites de mensagens, tempo e concorrência;</li>
            <li>Acesso administrativo restrito por papel conferido no banco e registro de ações.</li>
          </ul>
          <p>
            Nenhum sistema é totalmente imune a falhas. Se você identificar um
            problema de segurança, entre em contato pelo e-mail de privacidade
            e evite divulgar detalhes publicamente antes da correção.
          </p>
        </InfoSection>

        <InfoSection id="contato" title="Contato e mudanças">
          <p>
            Encarregado fictício de proteção de dados:{" "}
            <a href="mailto:privacidade@zenphi.example">
              privacidade@zenphi.example
            </a>
            . Atendimento e pedidos:{" "}
            <a href="mailto:suporte@zenphi.example">suporte@zenphi.example</a>{" "}
            ou <Link href="/suporte">Central de ajuda</Link>.
          </p>
          <p>
            Endereço fictício da loja: Rua Zenphi, 1618. Esta política pode ser
            atualizada para refletir mudanças no projeto; a data no topo indica
            a última versão fictícia, e alterações relevantes podem ser
            comunicadas por e-mail ou aviso no site.
          </p>
          <p>
            Veja também os <Link href="/termos">Termos de uso</Link>.
          </p>
        </InfoSection>
      </div>
    </ServicePage>
  );
}
