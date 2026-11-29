// One radar tab owns the USB receiver. Other AIRTRACK views subscribe to it.
const channel = new BroadcastChannel('sdr-airtrack-chrome-v1');
const feeds = {};
let owner = false;
channel.onmessage = ({data}) => {
  if (data.request && owner) channel.postMessage({feeds});
  if (data.feeds && !owner) Object.assign(feeds, data.feeds);
};
channel.postMessage({request: true});

function publishFeed(name, data) {
  owner = true;
  feeds[name] = data;
  channel.postMessage({feeds: {[name]: data}});
}

async function receiverFeed(path) {
  const data = feeds[path.split('?')[0]];
  return {ok: data != null, status: data == null ? 503 : 200, json: async () => data};
}
