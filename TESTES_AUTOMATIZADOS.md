# Testes automatizados — Itaitinga MTB Race

## Como executar localmente

Requisito: Node.js 20 ou superior.

```bash
npm run test:syntax
npm test
```

## Execução no GitHub

O workflow `.github/workflows/automated-tests.yml` executa automaticamente em:

- Push para a branch `main`;
- Pull requests direcionados à `main`;
- Execução manual pela aba Actions do GitHub.

## O que esta primeira etapa verifica

- Sintaxe do Worker e do JavaScript do painel;
- Existência do handler do Cloudflare Worker;
- Presença das rotas essenciais;
- Proteção da rota administrativa de concessão de descontos;
- Integração do painel com o endpoint de descontos;
- Presença e estrutura básica da migration do histórico de descontos;
- Carregamento do JavaScript pelo HTML administrativo.

## Segurança

Esta etapa é composta por verificações estáticas. Ela não acessa o Worker publicado, não conecta ao D1 de produção, não cria inscrições e não realiza cobranças.

Os testes de integração com banco isolado e as simulações de navegação com Playwright serão adicionados em uma etapa posterior, após preparar um ambiente de teste separado.
