const clients = new Set();

function registerClient(res) {
  clients.add(res);
}

function unregisterClient(res) {
  clients.delete(res);
}

function broadcast(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  clients.forEach((client) => client.write(payload));
}

function getClientCount() {
  return clients.size;
}

module.exports = {
  registerClient,
  unregisterClient,
  broadcast,
  getClientCount,
};
