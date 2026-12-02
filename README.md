# Minhas Dívidas

App de celular (PWA) para controlar as contas da casa: cadastrar o que deve, ver o que vence em cada mês,
marcar o que já foi pago e comparar com o dinheiro que entra. Funciona sem internet e pode ser
compartilhado entre duas pessoas, cada uma no seu celular.

**Usar:** https://minhas-dividas-7k2q.web.app (no celular: "Adicionar à Tela de Início" ou "Instalar app").

## O que tem
- **Resumo:** as contas do mês, com status (paga, vence logo, atrasada).
- **Contas:** cadastro de contas mensais (com ou sem parcelas) e únicas.
- **Carteira:** entradas e recebimentos; mostra a sobra do mês e o dinheiro em mãos.
- **Compartilhar:** login com Google e convite por código (vale 7 dias).
- **Cópia de segurança:** salvar e restaurar um arquivo com os dados.

## Como funciona
- HTML, CSS e JavaScript puros, sem build.
- Sem login, os dados ficam no aparelho (`localStorage`). Com login, ficam no Firestore em `casas/{id}`,
  e só os membros da casa leem e editam (`firestore.rules`).
- `sw.js` guarda os arquivos para abrir offline. **Ao mudar qualquer arquivo, aumente a `VERSAO` no `sw.js`.**

## Rodar e publicar
```
node servidor.js                       # testar em http://localhost:5173
firebase deploy --only hosting         # publicar (Firebase Hosting)
```
