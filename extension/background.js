chrome.action.onClicked.addListener((tab) => {
  if (tab.id)
    chrome.tabs.create({
      url: chrome.runtime.getURL(`importer.html?tab=${tab.id}`),
    });
});
