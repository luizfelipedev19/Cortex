"""Gera docs/bancos/aws-clf-c02.json (formato JSON v1 do importador de questões do Cortex).

Questões ORIGINAIS escritas para estudo do AWS Certified Cloud Practitioner (CLF-C02);
não reproduzem questões reais de prova. Confira detalhes e limites no site da AWS, pois
serviços e preços mudam.

Uso: python gerar-aws-clf-c02.py (grava aws-clf-c02.json ao lado do script, em UTF-8)
Se os nomes dos seus temas forem diferentes, ajuste o dicionário T abaixo e gere de novo.
"""
import json
import os
from datetime import datetime, timezone

# chave curta -> nome do tema na trilha (precisa bater com o nome cadastrado em Trilhas)
T = {
    "beneficios": "Benefícios da nuvem AWS",
    "wa": "Well-Architected Framework",
    "migracao": "Migração e adoção (CAF)",
    "economia": "Economia da nuvem",
    "shared": "Responsabilidade compartilhada",
    "iam": "IAM",
    "seg": "Serviços de segurança (KMS, GuardDuty, Shield, WAF, Artifact)",
    "conf": "Conformidade e governança",
    "global": "Infraestrutura global (Regiões, AZs, Edge)",
    "comp": "Computação (EC2, Lambda, ECS)",
    "stor": "Armazenamento (S3, EBS, EFS)",
    "db": "Bancos de dados (RDS, DynamoDB)",
    "rede": "Rede e entrega (VPC, Route 53, CloudFront)",
    "ia": "IA/ML e analytics",
    "deploy": "Implantação e acesso (Console, CLI, SDK)",
    "compra": "Modelos de compra (On-Demand, Reserved, Spot, Savings Plans)",
    "custos": "Contas e custos (Organizations, Cost Explorer, Budgets)",
    "suporte": "Planos de suporte e Trusted Advisor",
}
DOMINIO = {
    "beneficios": "d1-conceitos", "wa": "d1-conceitos", "migracao": "d1-conceitos", "economia": "d1-conceitos",
    "shared": "d2-seguranca", "iam": "d2-seguranca", "seg": "d2-seguranca", "conf": "d2-seguranca",
    "global": "d3-tecnologia", "comp": "d3-tecnologia", "stor": "d3-tecnologia", "db": "d3-tecnologia",
    "rede": "d3-tecnologia", "ia": "d3-tecnologia", "deploy": "d3-tecnologia",
    "compra": "d4-cobranca", "custos": "d4-cobranca", "suporte": "d4-cobranca",
}

Q = []


def _add(topic, item):
    item["topic"] = T[topic]
    item["tags"] = ["clf-c02", DOMINIO[topic]]
    item["source"] = "Cortex - banco inicial (original)"
    item.setdefault("weight", 1)
    Q.append(item)


def S(topic, stmt, right, wrong, expl, diff="easy"):
    """Escolha única: a correta é posicionada de forma determinística para variar a letra."""
    opts = list(wrong)
    pos = (len(Q) * 3 + 1) % (len(opts) + 1)
    opts.insert(pos, right)
    _add(topic, {
        "type": "single", "statementMd": stmt, "difficulty": diff, "explanationMd": expl,
        "options": [{"textMd": o, "isCorrect": o == right} for o in opts],
    })


def M(topic, stmt, rights, wrong, expl, diff="medium"):
    """Múltipla escolha (2+ corretas)."""
    opts = list(wrong)
    for i, r in enumerate(rights):
        opts.insert((len(Q) + i * 2) % (len(opts) + 1), r)
    _add(topic, {
        "type": "multiple", "statementMd": stmt, "difficulty": diff, "explanationMd": expl,
        "options": [{"textMd": o, "isCorrect": o in rights} for o in opts],
    })


def TF(topic, stmt, value, expl, diff="easy"):
    _add(topic, {"type": "true_false", "statementMd": stmt, "correctAnswer": value,
                 "difficulty": diff, "explanationMd": expl})


# ---------------------------------------------------------------- Domínio 1: conceitos de nuvem
S("beneficios", "Uma loja virtual recebe pouquíssimo tráfego durante o mês, mas triplica na Black Friday. Qual característica da nuvem permite aumentar e depois reduzir os recursos automaticamente conforme a demanda?",
  "Elasticidade", ["Imutabilidade", "Recuperação de desastres", "Federação de identidades"],
  "Elasticidade é a capacidade de adquirir e liberar recursos automaticamente acompanhando a demanda, pagando só pelo que usa.")
S("beneficios", "Ao migrar para a AWS, a empresa troca despesas de capital (CapEx) por qual tipo de despesa?",
  "Despesa variável (OpEx), paga conforme o uso", ["Despesa fixa mensal independente do uso", "Compra antecipada de servidores", "Contratos de manutenção de data center próprio"],
  "Na nuvem você paga como serviço de utilidade pública: em vez de comprar hardware antecipadamente, paga pelo consumo.")
S("beneficios", "Qual benefício da nuvem AWS permite colocar uma aplicação perto de clientes em vários países em poucos minutos?",
  "Alcance global: implantar em várias Regiões rapidamente", ["Compra de hardware com desconto", "Eliminação total de latência", "Controle físico do data center"],
  "A infraestrutura global da AWS permite implantar em diversas Regiões em minutos, reduzindo a latência para usuários distantes.")
M("beneficios", "Quais DOIS itens são benefícios da computação em nuvem? (Escolha duas.)",
  ["Parar de adivinhar a capacidade necessária", "Ganhar velocidade e agilidade para provisionar recursos"],
  ["Gastar mais com manutenção de data centers", "Depender de contratos de capacidade de longo prazo obrigatórios", "Ter custos fixos independentes do uso"],
  "Você ajusta a capacidade sob demanda e provisiona recursos em minutos, em vez de semanas. Manutenção de data center deixa de ser sua.")
S("beneficios", "O que significa dizer que a AWS oferece \"economias de escala\" ao cliente?",
  "Com muitos clientes, a AWS obtém custos menores e repassa preços mais baixos", ["O cliente paga menos apenas se comprar servidores físicos", "O preço sobe com o volume de uso", "Cada cliente tem um data center exclusivo"],
  "Agregando o uso de centenas de milhares de clientes, a AWS consegue custos menores que um cliente isolado e reduz preços ao longo do tempo.", "medium")
TF("beneficios", "Escalabilidade e elasticidade são exatamente a mesma coisa: ambas significam apenas poder crescer.", False,
   "Escalabilidade é a capacidade de crescer para suportar mais carga; elasticidade inclui crescer E encolher automaticamente conforme a demanda.", "medium")

S("wa", "Qual das alternativas NÃO é um pilar do AWS Well-Architected Framework?",
  "Conformidade regulatória", ["Segurança", "Confiabilidade", "Excelência operacional"],
  "Os seis pilares são: Excelência operacional, Segurança, Confiabilidade, Eficiência de desempenho, Otimização de custos e Sustentabilidade.")
S("wa", "Qual pilar do Well-Architected trata da capacidade de um sistema se recuperar de falhas e atender à demanda?",
  "Confiabilidade", ["Otimização de custos", "Sustentabilidade", "Excelência operacional"],
  "Confiabilidade: recuperar-se de falhas de infraestrutura/serviço, adquirir recursos para a demanda e mitigar interrupções.")
S("wa", "Qual ferramenta da AWS ajuda a revisar suas cargas de trabalho comparando-as com as boas práticas do Well-Architected?",
  "AWS Well-Architected Tool", ["AWS Artifact", "AWS Snowball", "Amazon Inspector"],
  "A Well-Architected Tool, no console, orienta uma revisão da arquitetura e sugere melhorias por pilar.")
TF("wa", "Sustentabilidade é um dos seis pilares do Well-Architected Framework.", True,
   "Sim: o pilar de Sustentabilidade foi adicionado e foca em minimizar o impacto ambiental de executar cargas na nuvem.")
S("wa", "Qual princípio de projeto de arquitetura na nuvem recomenda tratar falhas como algo esperado?",
  "Projetar para falhar e se recuperar automaticamente", ["Depender de um único componente muito potente", "Evitar qualquer automação", "Provisionar sempre para o pico máximo"],
  "Em sistemas distribuídos, componentes falham. Projete para tolerância a falhas (várias AZs, auto recuperação) e automatize a recuperação.", "medium")

S("migracao", "Qual estratégia de migração (\"R\") move uma aplicação para a nuvem com o mínimo de alterações, o chamado lift-and-shift?",
  "Rehost", ["Refactor", "Retire", "Repurchase"],
  "Rehost leva a aplicação como está para a AWS. Refactor reescreve para arquitetura nativa de nuvem; Retire desativa; Repurchase troca por um produto SaaS.")
S("migracao", "Uma empresa vai reescrever sua aplicação monolítica usando microsserviços e serviços gerenciados da AWS. Qual estratégia de migração é essa?",
  "Refactor (re-architect)", ["Rehost", "Retain", "Relocate"],
  "Refactor/re-architect altera o código e a arquitetura para aproveitar recursos nativos de nuvem, com mais esforço e maior ganho.", "medium")
S("migracao", "Qual serviço AWS ajuda a migrar bancos de dados para a AWS com tempo de inatividade mínimo?",
  "AWS Database Migration Service (DMS)", ["AWS Snowcone", "AWS Config", "Amazon Macie"],
  "O DMS replica dados continuamente entre origem e destino, permitindo migrações homogêneas ou heterogêneas com pouca indisponibilidade.")
S("migracao", "Uma empresa precisa transferir centenas de terabytes de dados para a AWS e a conexão de internet é lenta. Qual solução é adequada?",
  "Família AWS Snow (por exemplo, Snowball)", ["Amazon Route 53", "AWS WAF", "Amazon Rekognition"],
  "Dispositivos Snow transportam dados fisicamente (offline) para a AWS, evitando semanas ou meses de transferência pela rede.")
S("migracao", "Qual das opções é uma perspectiva do AWS Cloud Adoption Framework (CAF)?",
  "Governança", ["Marketing", "Hardware", "Varejo"],
  "As perspectivas do CAF são: Negócios, Pessoas, Governança, Plataforma, Segurança e Operações.", "medium")

S("economia", "Qual ferramenta permite estimar o custo mensal de uma arquitetura na AWS ANTES de criá-la?",
  "AWS Pricing Calculator", ["AWS Cost Explorer", "AWS Trusted Advisor", "AWS CloudTrail"],
  "O Pricing Calculator monta estimativas de custo para serviços e configurações planejadas. O Cost Explorer analisa custos já incorridos.")
S("economia", "Qual modelo de precificação básico da nuvem descreve pagar apenas pelos recursos consumidos?",
  "Pague conforme o uso (pay-as-you-go)", ["Licença perpétua antecipada", "Contrato fixo de 10 anos", "Compra de hardware dedicado"],
  "Pay-as-you-go: sem contratos longos nem compromissos iniciais, você paga pelo que consome.")
TF("economia", "Ao usar a nuvem, a empresa deixa de se preocupar com o custo de energia, refrigeração e espaço físico do data center.", True,
   "Esses custos de infraestrutura física passam a ser da AWS e já estão embutidos no preço dos serviços.")

# ---------------------------------------------------------------- Domínio 2: segurança e conformidade
S("shared", "No modelo de responsabilidade compartilhada, quem é responsável por aplicar patches no sistema operacional convidado de uma instância Amazon EC2?",
  "O cliente", ["A AWS", "O fabricante do hardware", "O provedor da internet"],
  "A AWS cuida da segurança \"DA\" nuvem (hardware, hypervisor, instalações). O cliente cuida da segurança \"NA\" nuvem: SO convidado, aplicações, dados e configuração de rede.")
S("shared", "Qual destas tarefas é de responsabilidade da AWS no modelo de responsabilidade compartilhada?",
  "Segurança física dos data centers", ["Gerenciar usuários e permissões do IAM", "Criptografar os dados do cliente no S3", "Configurar security groups"],
  "Instalações físicas, hardware e infraestrutura global são da AWS. Identidades, dados e configurações são do cliente.")
S("shared", "Ao usar o Amazon RDS, quem aplica patches no sistema operacional da instância subjacente e no software do motor de banco de dados?",
  "A AWS, por ser um serviço gerenciado", ["O cliente, sempre manualmente", "O fornecedor do banco, diretamente", "Ninguém: não é necessário aplicar patches"],
  "Em serviços gerenciados, a AWS assume mais responsabilidades (SO e patching do motor). O cliente continua responsável pelos dados, acessos e pela configuração do banco.", "medium")
M("shared", "Quais DOIS itens são responsabilidade do cliente na AWS? (Escolha duas.)",
  ["Configurar corretamente as regras de security groups", "Gerenciar as permissões de acesso aos dados armazenados"],
  ["Manter a energia e o resfriamento dos data centers", "Substituir discos físicos com falha", "Proteger o hypervisor"],
  "Configurar firewalls virtuais e controlar acesso a dados é do cliente; energia, discos e hypervisor são da AWS.", "medium")
TF("shared", "Se um bucket S3 foi deixado público por engano, a AWS é a responsável por esse vazamento.", False,
   "A configuração de acesso do bucket é responsabilidade do cliente. A AWS fornece as ferramentas para proteger.", "medium")

S("iam", "Qual é a melhor prática para o usuário root de uma conta AWS?",
  "Ativar MFA e usá-lo apenas em tarefas que exigem root", ["Compartilhar a senha com a equipe", "Criar access keys e usá-las no dia a dia", "Desativar o MFA para evitar bloqueio"],
  "O root tem acesso irrestrito. Proteja com MFA, não crie access keys e use usuários/papéis do IAM no cotidiano.")
S("iam", "Qual princípio recomenda conceder somente as permissões necessárias para realizar uma tarefa?",
  "Privilégio mínimo", ["Defesa em profundidade", "Alta disponibilidade", "Elasticidade"],
  "Princípio do menor privilégio: comece com nenhuma permissão e adicione apenas o necessário.")
S("iam", "Uma aplicação em uma instância EC2 precisa ler objetos de um bucket S3. Qual é a forma mais segura de dar esse acesso?",
  "Anexar uma função (role) do IAM à instância", ["Gravar access keys no código da aplicação", "Usar as credenciais do usuário root", "Tornar o bucket público"],
  "Funções do IAM fornecem credenciais temporárias, sem guardar segredos fixos em código ou disco.", "medium")
S("iam", "O que é um grupo do IAM?",
  "Uma coleção de usuários IAM à qual se aplicam políticas", ["Um conjunto de regiões", "Um tipo de instância EC2", "Uma chave de criptografia"],
  "Grupos facilitam a administração: você anexa políticas ao grupo e todos os usuários dele herdam as permissões.")
S("iam", "Qual serviço oferece login único (SSO) centralizado para acessar várias contas AWS e aplicações da força de trabalho?",
  "AWS IAM Identity Center", ["Amazon Cognito para clientes de um app móvel apenas", "AWS Shield", "Amazon GuardDuty"],
  "O IAM Identity Center (sucessor do AWS SSO) centraliza acesso a múltiplas contas e aplicações com a sua base de identidades.", "medium")
TF("iam", "Políticas do IAM são documentos em formato JSON que definem permissões.", True,
   "Sim: cada política contém declarações (Effect, Action, Resource, Condition) em JSON.")
M("iam", "Quais DOIS métodos adicionam uma camada de segurança à autenticação de usuários? (Escolha duas.)",
  ["Autenticação multifator (MFA)", "Exigir uma política de senhas forte"],
  ["Compartilhar uma conta entre vários usuários", "Reutilizar a mesma senha em todos os serviços"],
  "MFA e senhas fortes reduzem o risco de credenciais comprometidas. Contas e senhas compartilhadas fazem o oposto.", "medium")

S("seg", "Qual serviço cria e gerencia chaves de criptografia para proteger seus dados?",
  "AWS Key Management Service (AWS KMS)", ["AWS Artifact", "Amazon Route 53", "AWS Snowball"],
  "O KMS permite criar, rotacionar e controlar o uso de chaves de criptografia, integrando-se a muitos serviços AWS.")
S("seg", "Qual serviço faz detecção inteligente de ameaças, analisando logs como CloudTrail, VPC Flow Logs e DNS?",
  "Amazon GuardDuty", ["AWS WAF", "AWS Artifact", "Amazon Athena"],
  "O GuardDuty identifica atividades suspeitas ou maliciosas (por exemplo, credenciais comprometidas) sem exigir agentes.")
S("seg", "Qual serviço protege aplicações contra ataques DDoS?",
  "AWS Shield", ["AWS KMS", "Amazon Inspector", "AWS Config"],
  "O Shield Standard é ativado sem custo extra; o Shield Advanced oferece proteção reforçada e suporte especializado.")
S("seg", "Qual serviço filtra tráfego web e bloqueia ataques de camada 7, como injeção de SQL e cross-site scripting?",
  "AWS WAF", ["AWS Shield Standard", "AWS Direct Connect", "Amazon Macie"],
  "O WAF (firewall de aplicações web) usa regras para permitir ou bloquear requisições HTTP/HTTPS, protegendo CloudFront, ALB e API Gateway.", "medium")
S("seg", "Qual serviço descobre e protege dados sensíveis (como dados pessoais) armazenados no Amazon S3 usando machine learning?",
  "Amazon Macie", ["Amazon Inspector", "AWS Shield", "AWS Artifact"],
  "O Macie identifica dados sensíveis (PII) em buckets S3 e alerta sobre riscos de exposição.", "medium")
S("seg", "Qual serviço verifica automaticamente instâncias EC2, imagens de contêiner e funções Lambda em busca de vulnerabilidades de software?",
  "Amazon Inspector", ["Amazon Macie", "AWS WAF", "Amazon Route 53"],
  "O Inspector faz gestão automatizada de vulnerabilidades e exposição de rede.", "medium")
S("seg", "Onde o cliente pode baixar relatórios de conformidade da AWS (como SOC e ISO) sob demanda?",
  "AWS Artifact", ["AWS Config", "Amazon Inspector", "AWS CloudTrail"],
  "O Artifact é o portal de autoatendimento para relatórios de auditoria e acordos de conformidade.")
S("seg", "Qual serviço armazena e rotaciona automaticamente segredos, como senhas de banco de dados e chaves de API?",
  "AWS Secrets Manager", ["AWS Shield", "Amazon GuardDuty", "AWS Snowball"],
  "O Secrets Manager guarda segredos de forma segura, controla o acesso e pode rotacionar credenciais automaticamente.", "medium")

S("conf", "Qual serviço registra as chamadas de API feitas na sua conta AWS (quem fez o quê e quando)?",
  "AWS CloudTrail", ["Amazon CloudWatch Metrics", "AWS Trusted Advisor", "Amazon SNS"],
  "O CloudTrail registra eventos de gerenciamento e de dados para auditoria, governança e investigação de incidentes.")
S("conf", "Qual serviço avalia continuamente se as configurações dos recursos estão em conformidade com regras definidas?",
  "AWS Config", ["Amazon Polly", "AWS Direct Connect", "Amazon Aurora"],
  "O Config registra o histórico de configurações e verifica a conformidade com regras (por exemplo, volumes EBS devem ser criptografados).", "medium")
S("conf", "Qual recurso do AWS Organizations permite restringir quais ações as contas-membro podem executar, mesmo que um usuário tenha permissão no IAM?",
  "Políticas de controle de serviço (SCPs)", ["Security groups", "Network ACLs", "Políticas de bucket"],
  "SCPs definem o limite máximo de permissões para contas ou unidades organizacionais (OUs).", "hard")
TF("conf", "Os dados que você armazena em uma Região AWS não saem dela, a menos que você mesmo os mova ou replique.", True,
   "A AWS não move seu conteúdo entre Regiões sem sua ação. Isso ajuda no cumprimento de requisitos de residência de dados.", "medium")
S("conf", "Qual serviço ajuda a configurar e governar um ambiente multi-conta seguro, aplicando guardrails automaticamente?",
  "AWS Control Tower", ["Amazon Lightsail", "AWS Batch", "Amazon Lex"],
  "O Control Tower automatiza a criação de uma landing zone multi-conta com guardrails baseados em boas práticas.", "hard")

# ---------------------------------------------------------------- Domínio 3: tecnologia e serviços
S("global", "Qual é a definição de uma Zona de Disponibilidade (AZ)?",
  "Um ou mais data centers discretos, com energia e rede redundantes, em uma Região", ["Um país inteiro com vários provedores", "Um ponto de presença de CDN", "Uma conta AWS isolada"],
  "Cada Região tem várias AZs, isoladas entre si mas conectadas por links de baixa latência.")
S("global", "Qual é a forma recomendada de tornar uma aplicação altamente disponível dentro de uma Região?",
  "Distribuí-la em várias Zonas de Disponibilidade", ["Executá-la em uma única AZ", "Executá-la em uma única instância grande", "Usar apenas o usuário root"],
  "Se uma AZ falhar, os recursos em outras AZs continuam atendendo.")
S("global", "Qual serviço usa pontos de presença (edge locations) para entregar conteúdo com baixa latência a usuários no mundo todo?",
  "Amazon CloudFront", ["Amazon RDS", "AWS Config", "Amazon EBS"],
  "O CloudFront é uma CDN que faz cache do conteúdo nas edge locations próximas aos usuários.")
M("global", "Quais DOIS fatores devem ser considerados ao escolher uma Região AWS? (Escolha duas.)",
  ["Latência para os usuários finais", "Requisitos de conformidade e residência de dados"],
  ["A cor do console da AWS", "O número de funcionários da AWS na Região"],
  "Também contam o preço (varia por Região) e a disponibilidade dos serviços necessários.", "medium")
TF("global", "Todos os serviços da AWS estão disponíveis em todas as Regiões ao mesmo tempo.", False,
   "A disponibilidade de serviços varia por Região; verifique antes de planejar a arquitetura.", "medium")

S("comp", "Qual serviço oferece servidores virtuais redimensionáveis na nuvem?",
  "Amazon EC2", ["AWS Lambda", "Amazon S3", "AWS Config"],
  "O EC2 fornece instâncias (máquinas virtuais) com controle sobre SO, rede e armazenamento.")
S("comp", "Qual serviço executa código em resposta a eventos, sem provisionar nem gerenciar servidores, cobrando por requisição e tempo de execução?",
  "AWS Lambda", ["Amazon EC2 Dedicated Host", "Amazon EBS", "AWS Direct Connect"],
  "Lambda é computação serverless orientada a eventos, com cobrança por número de invocações e duração.")
S("comp", "Qual serviço distribui automaticamente o tráfego de entrada entre várias instâncias EC2?",
  "Elastic Load Balancing (ELB)", ["Amazon Route 53 Resolver apenas", "AWS Snowball", "Amazon Athena"],
  "O ELB distribui o tráfego entre destinos saudáveis, em uma ou mais AZs, aumentando a disponibilidade.")
S("comp", "Qual recurso adiciona ou remove instâncias EC2 automaticamente conforme a demanda?",
  "Amazon EC2 Auto Scaling", ["AWS Artifact", "Amazon Macie", "AWS Organizations"],
  "O Auto Scaling mantém a disponibilidade e ajusta a capacidade com base em políticas e métricas.")
S("comp", "Qual serviço executa contêineres sem que você gerencie servidores ou clusters de instâncias?",
  "AWS Fargate", ["Amazon EC2 com gerenciamento manual", "Amazon S3", "AWS Backup"],
  "O Fargate é um mecanismo de computação serverless para contêineres, compatível com o ECS e o EKS.", "medium")
S("comp", "Qual serviço gerenciado executa Kubernetes na AWS?",
  "Amazon EKS", ["Amazon ECS apenas", "AWS Lambda", "Amazon Lightsail Storage"],
  "O EKS (Elastic Kubernetes Service) executa o plano de controle do Kubernetes. O ECS é o orquestrador de contêineres próprio da AWS.", "medium")
TF("comp", "O AWS Lambda é adequado para executar tarefas que duram várias horas continuamente.", False,
   "O Lambda tem tempo máximo de execução de 15 minutos por invocação. Para tarefas longas, considere EC2, contêineres ou AWS Batch.", "hard")

S("stor", "Qual serviço oferece armazenamento de objetos com alta durabilidade e escalabilidade praticamente ilimitada?",
  "Amazon S3", ["Amazon EBS", "Amazon RDS", "Amazon EC2"],
  "O S3 armazena objetos em buckets, com durabilidade de 99,999999999% (11 noves).")
S("stor", "Qual tipo de armazenamento fornece volumes de bloco que são anexados a instâncias EC2?",
  "Amazon EBS", ["Amazon S3 Glacier", "Amazon CloudFront", "AWS Snowball"],
  "O EBS é armazenamento em bloco persistente, atrelado a uma AZ e usado como disco da instância.")
S("stor", "Qual serviço oferece um sistema de arquivos compartilhado (NFS) que várias instâncias Linux podem montar ao mesmo tempo?",
  "Amazon EFS", ["Amazon EBS", "Amazon S3 Glacier Deep Archive", "AWS Lambda"],
  "O EFS é um sistema de arquivos elástico e compartilhado entre várias instâncias e AZs.", "medium")
S("stor", "Qual classe de armazenamento do S3 é indicada para arquivamento de longo prazo com o menor custo, aceitando recuperação em horas?",
  "S3 Glacier Deep Archive", ["S3 Standard", "S3 Intelligent-Tiering", "S3 One Zone-IA"],
  "O Glacier Deep Archive é a classe de menor custo, para dados raramente acessados (retenção de anos).", "medium")
S("stor", "Os dados têm padrão de acesso desconhecido ou que muda ao longo do tempo. Qual classe do S3 move automaticamente os objetos entre camadas para otimizar o custo?",
  "S3 Intelligent-Tiering", ["S3 Glacier Deep Archive", "S3 Standard apenas", "Amazon EBS Snapshot"],
  "O Intelligent-Tiering monitora o acesso e move objetos entre camadas de acesso frequente e infrequente automaticamente.", "medium")
TF("stor", "Um volume EBS pode ser anexado a uma instância EC2 localizada em uma AZ diferente da do volume.", False,
   "Volumes EBS vivem em uma única AZ e só podem ser anexados a instâncias na mesma AZ. Para mover, use snapshots.", "hard")
S("stor", "Qual recurso do S3 move ou expira objetos automaticamente depois de um período, para reduzir custos?",
  "Regras de ciclo de vida (Lifecycle)", ["Security groups", "Route tables", "AWS Config rules"],
  "Regras de ciclo de vida fazem a transição entre classes de armazenamento ou a exclusão de objetos após certo tempo.", "medium")

S("db", "Qual serviço oferece bancos de dados relacionais gerenciados (como MySQL, PostgreSQL e SQL Server) com backups e patches automatizados?",
  "Amazon RDS", ["Amazon DynamoDB", "Amazon S3", "Amazon Neptune"],
  "O RDS gerencia provisionamento, backup, patching e Multi-AZ para bancos relacionais.")
S("db", "Qual serviço é um banco de dados NoSQL de chave-valor e documentos, serverless, com latência de milissegundos de um dígito?",
  "Amazon DynamoDB", ["Amazon RDS for Oracle", "Amazon Redshift", "Amazon EBS"],
  "O DynamoDB escala horizontalmente e oferece desempenho consistente em qualquer volume.")
S("db", "Qual serviço é um data warehouse para análises SQL em grande escala?",
  "Amazon Redshift", ["Amazon ElastiCache", "Amazon DynamoDB", "Amazon Lightsail"],
  "O Redshift é otimizado para consultas analíticas (OLAP) sobre grandes volumes de dados.", "medium")
S("db", "Qual serviço acelera aplicações mantendo dados em memória (Redis ou Memcached)?",
  "Amazon ElastiCache", ["Amazon Aurora", "Amazon S3", "AWS Glue"],
  "O ElastiCache reduz a latência e a carga do banco ao guardar dados acessados com frequência em memória.")
S("db", "Qual é o principal objetivo de habilitar o Multi-AZ em uma instância do Amazon RDS?",
  "Alta disponibilidade com failover automático", ["Aumentar o desempenho de leitura", "Reduzir o custo do armazenamento", "Executar o banco em outra Região"],
  "O Multi-AZ mantém uma réplica síncrona em outra AZ e faz failover se a primária falhar. Para escalar leituras use réplicas de leitura.", "medium")
S("db", "Qual serviço de banco de dados é próprio para dados altamente conectados, como redes sociais e detecção de fraude (grafos)?",
  "Amazon Neptune", ["Amazon Redshift", "Amazon ElastiCache", "Amazon RDS for MySQL"],
  "O Neptune é um banco de dados de grafos gerenciado.", "medium")
TF("db", "O Amazon Aurora é compatível com MySQL e PostgreSQL e foi projetado para a nuvem.", True,
   "Aurora é um banco relacional nativo da AWS, compatível com MySQL e PostgreSQL.", "medium")

S("rede", "O que é uma Amazon VPC?",
  "Uma rede virtual logicamente isolada na AWS, que você controla", ["Um serviço de e-mail", "Um tipo de instância EC2", "Uma ferramenta de faturamento"],
  "Na VPC você define faixas de IP, sub-redes, tabelas de rotas e gateways.")
S("rede", "Qual serviço de DNS altamente disponível e escalável traduz nomes de domínio para endereços IP?",
  "Amazon Route 53", ["Amazon CloudFront", "AWS Direct Connect", "Amazon VPC Flow Logs"],
  "O Route 53 também faz registro de domínios e verificações de integridade com roteamento por latência, geolocalização, etc.")
S("rede", "Qual serviço cria uma conexão de rede privada e dedicada entre o data center da empresa e a AWS, sem passar pela internet pública?",
  "AWS Direct Connect", ["AWS Site-to-Site VPN", "Amazon CloudFront", "AWS WAF"],
  "O Direct Connect oferece conexão dedicada, com largura de banda consistente. A VPN Site-to-Site é criptografada, mas trafega pela internet.", "medium")
S("rede", "Qual diferença descreve corretamente security groups e network ACLs?",
  "Security groups são stateful e atuam na instância; NACLs são stateless e atuam na sub-rede", ["Security groups são stateless e atuam na sub-rede", "Ambos atuam só na camada de aplicação", "NACLs são stateful e atuam na instância"],
  "Security groups só têm regras de permissão e lembram o estado da conexão. NACLs avaliam entrada e saída separadamente.", "hard")
S("rede", "Instâncias em uma sub-rede privada precisam baixar atualizações da internet sem ficarem acessíveis de fora. O que usar?",
  "NAT Gateway", ["Internet Gateway ligado diretamente às instâncias privadas", "AWS Direct Connect", "Amazon CloudFront"],
  "O NAT Gateway permite conexões de saída iniciadas pelas instâncias privadas e bloqueia conexões iniciadas de fora.", "hard")
S("rede", "Qual componente permite a comunicação entre uma VPC e a internet pública?",
  "Internet Gateway", ["Virtual Private Gateway apenas", "AWS KMS", "Amazon Macie"],
  "O Internet Gateway é anexado à VPC e, com rotas adequadas, dá acesso à internet às sub-redes públicas.", "medium")

S("ia", "Qual serviço identifica objetos, pessoas e texto em imagens e vídeos?",
  "Amazon Rekognition", ["Amazon Polly", "Amazon Lex", "Amazon Athena"],
  "O Rekognition faz análise de imagem e vídeo, como detecção de rostos e objetos, sem exigir conhecimento de ML.")
S("ia", "Qual serviço converte texto em fala natural?",
  "Amazon Polly", ["Amazon Transcribe", "Amazon Textract", "Amazon Comprehend"],
  "Polly = texto em fala. Transcribe = fala em texto.")
S("ia", "Qual serviço extrai texto e dados de documentos digitalizados, como formulários e tabelas?",
  "Amazon Textract", ["Amazon Rekognition Video", "Amazon Translate", "AWS Glue"],
  "O Textract vai além do OCR: identifica formulários, tabelas e campos.", "medium")
S("ia", "Qual serviço permite criar, treinar e implantar modelos de machine learning em escala?",
  "Amazon SageMaker", ["Amazon Polly", "AWS Shield", "Amazon Route 53"],
  "O SageMaker cobre o fluxo completo de ML: preparar dados, treinar, ajustar e implantar modelos.")
S("ia", "Qual serviço dá acesso a modelos de base (foundation models) de IA generativa por meio de uma API?",
  "Amazon Bedrock", ["Amazon Textract", "AWS Config", "Amazon ElastiCache"],
  "O Bedrock oferece modelos de várias empresas por uma API gerenciada, sem gerenciar infraestrutura.", "medium")
S("ia", "Qual serviço permite consultar dados no Amazon S3 usando SQL padrão, sem provisionar servidores?",
  "Amazon Athena", ["Amazon RDS", "Amazon Redshift com cluster sempre ligado", "AWS Direct Connect"],
  "O Athena é serverless e cobra por quantidade de dados verificados nas consultas.", "medium")
S("ia", "Qual serviço de business intelligence cria painéis e visualizações interativas?",
  "Amazon QuickSight", ["Amazon Kinesis", "AWS Glue", "Amazon Macie"],
  "O QuickSight é o serviço de BI da AWS para dashboards e análises.")
S("ia", "Qual serviço processa e analisa dados em streaming em tempo real?",
  "Amazon Kinesis", ["Amazon Glacier", "AWS Artifact", "AWS Snowball"],
  "O Kinesis coleta, processa e analisa fluxos de dados em tempo real, como logs e telemetria.", "medium")

S("deploy", "Qual serviço permite provisionar recursos da AWS por meio de modelos de código (infraestrutura como código)?",
  "AWS CloudFormation", ["Amazon Inspector", "AWS Artifact", "Amazon Lightsail Containers"],
  "O CloudFormation cria e atualiza pilhas de recursos a partir de modelos JSON ou YAML de forma repetível.")
S("deploy", "Qual ferramenta permite gerenciar serviços da AWS por comandos em um terminal e em scripts?",
  "AWS Command Line Interface (CLI)", ["AWS Artifact", "Amazon Polly", "AWS Snowball Edge"],
  "A CLI permite automatizar tarefas com comandos. O console é a interface web; os SDKs são para usar a AWS dentro de código.")
S("deploy", "Um desenvolvedor quer chamar serviços da AWS a partir do código de uma aplicação em Python. O que usar?",
  "SDK da AWS (Boto3)", ["AWS Management Console", "Amazon Route 53", "AWS Direct Connect"],
  "Os SDKs (como o Boto3 para Python) oferecem bibliotecas para integrar serviços AWS ao código.", "medium")
S("deploy", "Qual serviço permite enviar o código da aplicação e deixa que a AWS cuide do provisionamento, balanceamento e escalonamento?",
  "AWS Elastic Beanstalk", ["AWS CloudTrail", "Amazon Macie", "AWS Direct Connect"],
  "O Elastic Beanstalk implanta e gerencia a aplicação, enquanto você mantém o controle dos recursos subjacentes.", "medium")
S("deploy", "Qual serviço coleta métricas, registros e cria alarmes para monitorar recursos e aplicações?",
  "Amazon CloudWatch", ["AWS CloudTrail", "AWS Artifact", "Amazon Macie"],
  "CloudWatch = desempenho e operação (métricas, logs, alarmes). CloudTrail = quem chamou qual API (auditoria).")
TF("deploy", "Para usar a AWS por programação (CLI ou SDK), você precisa de credenciais, como uma função IAM ou access keys.", True,
   "As chamadas à API da AWS são autenticadas; prefira credenciais temporárias de funções sempre que possível.", "medium")

# ---------------------------------------------------------------- Domínio 4: cobrança, preços e suporte
S("compra", "Qual modelo de compra do EC2 oferece desconto de até cerca de 90%, mas as instâncias podem ser interrompidas pela AWS?",
  "Spot Instances", ["On-Demand", "Dedicated Hosts", "Reserved Instances de 3 anos"],
  "Spot usa capacidade ociosa, com grande desconto. Adequado a cargas tolerantes a falhas e flexíveis (processamento em lote, por exemplo).")
S("compra", "Uma carga de trabalho estável e previsível rodará por 3 anos. Qual opção tende a ser a mais econômica?",
  "Reserved Instances ou Savings Plans", ["On-Demand", "Spot Instances", "Instâncias de teste gratuitas"],
  "Compromissos de 1 ou 3 anos concedem descontos significativos em relação ao On-Demand.", "medium")
S("compra", "Qual modelo é indicado para cargas de trabalho curtas, imprevisíveis e sem compromisso de longo prazo?",
  "On-Demand", ["Reserved de 3 anos", "Savings Plans de 3 anos", "Compra de hardware"],
  "On-Demand: sem compromisso, pagamento por segundo ou por hora. Mais caro por hora, porém flexível.")
S("compra", "Qual opção de compra oferece desconto em troca de um compromisso de gasto por hora (US$/h) durante 1 ou 3 anos, com flexibilidade entre tipos de instância?",
  "Savings Plans", ["Spot Instances", "Dedicated Hosts On-Demand", "AWS Free Tier"],
  "Savings Plans compromete um valor por hora e aplica o desconto automaticamente, com mais flexibilidade que Reserved Instances.", "medium")
S("compra", "Qual das alternativas costuma gerar cobrança na AWS?",
  "Transferência de dados de saída para a internet", ["Transferência de dados de entrada na AWS", "Criar uma conta", "Criar usuários do IAM"],
  "Dados que entram na AWS geralmente são gratuitos; dados que saem para a internet são cobrados. IAM não tem custo.", "medium")
M("compra", "Quais DOIS fatores influenciam diretamente o custo do Amazon S3? (Escolha duas.)",
  ["Quantidade de dados armazenados e a classe de armazenamento", "Número de requisições e transferência de dados de saída"],
  ["O número de usuários IAM criados", "A cor do tema do console"],
  "O S3 cobra por armazenamento, requisições e saída de dados, entre outros.", "medium")
TF("compra", "Uma instância EC2 parada (stopped) continua gerando cobrança pelos volumes EBS anexados.", True,
   "A instância parada não gera cobrança de computação, mas os volumes EBS continuam sendo cobrados.", "hard")
S("compra", "Qual é uma característica do AWS Free Tier?",
  "Inclui ofertas gratuitas por prazo limitado, ofertas sempre gratuitas e testes de curta duração", ["Dá acesso gratuito e ilimitado a todos os serviços", "Só vale para contas root", "Só vale para clientes empresariais"],
  "As ofertas e os limites variam por serviço. Acompanhe o uso para não ultrapassar os limites gratuitos.", "medium")

S("custos", "Qual benefício o faturamento consolidado do AWS Organizations oferece?",
  "Uma fatura única e descontos por volume agregando o uso de todas as contas", ["Acesso gratuito a todos os serviços", "Remoção da cobrança de transferência de dados", "Suporte Enterprise sem custo"],
  "A conta de gerenciamento recebe a fatura e o uso combinado pode alcançar faixas de desconto por volume.")
S("custos", "Qual serviço permite visualizar, analisar e prever os custos e o uso da AWS ao longo do tempo?",
  "AWS Cost Explorer", ["AWS Pricing Calculator", "AWS Trusted Advisor", "Amazon Macie"],
  "O Cost Explorer analisa gastos passados e projeta tendências. O Pricing Calculator estima custos futuros.")
S("custos", "Qual serviço envia alertas quando o gasto real ou previsto ultrapassa um limite definido?",
  "AWS Budgets", ["AWS CloudTrail", "AWS Artifact", "Amazon Polly"],
  "O AWS Budgets permite definir orçamentos de custo ou de uso e receber notificações.")
S("custos", "Qual recurso permite associar custos a projetos ou departamentos, classificando os recursos com rótulos?",
  "Tags de alocação de custos", ["Security groups", "Route tables", "Chaves de KMS"],
  "Tags permitem agrupar e filtrar custos em relatórios, como o Cost Explorer.")
S("custos", "Qual relatório oferece o conjunto de dados de custo e uso mais detalhado disponível na AWS?",
  "AWS Cost and Usage Report", ["AWS Artifact", "Relatório do Trusted Advisor", "Relatório de integridade do AWS Health"],
  "O CUR contém os dados mais completos de cobrança, com granularidade por recurso, e pode ser consultado com o Athena.", "hard")

S("suporte", "Qual plano de suporte oferece um Technical Account Manager (TAM) designado?",
  "Enterprise", ["Basic", "Developer", "Business"],
  "O TAM designado é parte do Enterprise Support (e o Enterprise On-Ramp oferece um conjunto de TAMs compartilhado).")
S("suporte", "Qual serviço fornece recomendações em tempo real para otimizar custos, desempenho, segurança, tolerância a falhas e limites de serviço?",
  "AWS Trusted Advisor", ["AWS CloudTrail", "AWS Artifact", "Amazon Inspector"],
  "O Trusted Advisor inspeciona o ambiente e sugere melhorias nessas categorias. O conjunto completo de verificações exige Business ou superior.", "medium")
TF("suporte", "O plano Basic inclui suporte por telefone 24 horas por dia, 7 dias por semana.", False,
   "O Basic inclui atendimento de contas e cobrança, documentação e fóruns. Suporte técnico 24/7 por telefone e chat começa no plano Business.", "medium")
S("suporte", "Uma empresa roda cargas de produção e precisa de suporte técnico 24/7 e tempo de resposta menor que 1 hora para problemas críticos. Qual é o plano mais baixo adequado?",
  "Business", ["Basic", "Developer", "Nenhum plano atende"],
  "O Business oferece suporte 24/7 e respostas em até 1 hora para casos de produção com impacto crítico (confira os tempos atuais no site da AWS).", "hard")
S("suporte", "Onde o cliente encontra avisos sobre eventos de serviço que podem afetar seus recursos?",
  "AWS Health Dashboard", ["AWS Pricing Calculator", "Amazon Athena", "AWS Snowcone"],
  "O Health Dashboard mostra o status dos serviços e eventos que afetam sua conta.", "medium")


def main():
    doc = {
        "version": 1,
        "exportedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z"),
        "questions": Q,
    }
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "aws-clf-c02.json")
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        json.dump(doc, f, ensure_ascii=False, indent=2)
    print(f"{len(Q)} questoes gravadas em {out}")


if __name__ == "__main__":
    main()
