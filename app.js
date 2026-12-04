(function () {
  const appHeading = document.getElementById('app-heading');
  const langToggle = document.getElementById('lang-toggle');

  const form = document.getElementById('check-form');
  const messageInput = document.getElementById('message-input');
  const micBtn = document.getElementById('mic-btn');
  const checkBtn = document.getElementById('check-btn');
  const voiceStatus = document.getElementById('voice-status');
  const errorBox = document.getElementById('error-box');

  const verdictCard = document.getElementById('verdict-card');
  const verdictBadge = document.getElementById('verdict-badge');
  const verdictReason = document.getElementById('verdict-reason');
  const verdictNextStep = document.getElementById('verdict-next-step');
  const linkFlagsBox = document.getElementById('link-flags-box');
  const linkFlagsList = document.getElementById('link-flags-list');

  const followupCard = document.getElementById('followup-card');
  const followupForm = document.getElementById('followup-form');
  const followupInput = document.getElementById('followup-input');
  const followupBtn = document.getElementById('followup-btn');
  const followupAnswer = document.getElementById('followup-answer');
  const followupNote = document.getElementById('followup-note');

  // Hindi/English toggle changes ONLY the heading and button labels
  const LABELS = {
    en: {
      heading: 'Scam Check',
      toggle: 'हिन्दी',
      mic: 'Speak',
      check: 'Check Message',
      checking: 'Checking…',
      followup: 'Ask Follow-up',
      asking: 'Asking…'
    },
    hi: {
      heading: 'स्कैम चेक',
      toggle: 'English',
      mic: 'बोलें',
      check: 'संदेश जांचें',
      checking: 'जांच हो रही है…',
      followup: 'अगला सवाल पूछें',
      asking: 'पूछा जा रहा है…'
    }
  };

  let currentLang = 'en';
  let isListening = false;
  let isChecking = false;
  let isAskingFollowup = false;

  let lastMessage = '';
  let lastResult = null;
  let followupUsed = false;

  function applyLabels() {
    const t = LABELS[currentLang];
    appHeading.textContent = t.heading;
    langToggle.textContent = t.toggle;
    if (!isListening) {
      micBtn.textContent = t.mic;
    }
    checkBtn.textContent = isChecking ? t.checking : t.check;
    followupBtn.textContent = isAskingFollowup ? t.asking : t.followup;
  }

  langToggle.addEventListener('click', () => {
    currentLang = currentLang === 'en' ? 'hi' : 'en';
    applyLabels();
  });

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;

  if (!SpeechRecognition) {
    micBtn.disabled = true;
    voiceStatus.textContent = 'Voice input is not supported in this browser. Please type instead.';
  } else {
    recognition = new SpeechRecognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      isListening = true;
      micBtn.classList.add('listening');
      micBtn.textContent = 'Listening…';
      voiceStatus.textContent = 'Listening…';
    };

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        messageInput.value = messageInput.value.trim()
          ? `${messageInput.value.trim()} ${transcript}`
          : transcript;
      }
    };

    recognition.onerror = (event) => {
      voiceStatus.textContent =
        event.error === 'not-allowed'
          ? 'Microphone permission was denied.'
          : 'Could not hear clearly. Please try again or type your message.';
    };

    recognition.onend = () => {
      isListening = false;
      micBtn.classList.remove('listening');
      applyLabels();
      if (voiceStatus.textContent === 'Listening…') {
        voiceStatus.textContent = '';
      }
    };
  }

  micBtn.addEventListener('click', () => {
    if (!recognition) return;
    if (isListening) {
      recognition.stop();
      return;
    }
    hideError();
    try {
      recognition.start();
    } catch {
      voiceStatus.textContent = 'Could not start microphone. Please try again.';
    }
  });

  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.classList.remove('hidden');
  }

  function hideError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  function resetFollowup() {
    followupUsed = false;
    followupInput.value = '';
    followupInput.disabled = false;
    followupBtn.disabled = false;
    followupForm.classList.remove('hidden');
    followupAnswer.textContent = '';
    followupAnswer.classList.add('hidden');
    followupNote.classList.add('hidden');
  }

  function renderVerdict(data) {
    verdictCard.classList.remove('hidden', 'verdict-scam', 'verdict-safe', 'verdict-unsure');

    if (data.verdict === 'SCAM') {
      verdictCard.classList.add('verdict-scam');
    } else if (data.verdict === 'LOOKS SAFE') {
      verdictCard.classList.add('verdict-safe');
    } else {
      verdictCard.classList.add('verdict-unsure');
    }

    verdictBadge.textContent = data.verdict;
    verdictReason.textContent = data.reason;
    verdictNextStep.textContent = data.nextStep;

    linkFlagsList.innerHTML = '';
    if (Array.isArray(data.linkFlags) && data.linkFlags.length > 0) {
      for (const flag of data.linkFlags) {
        const li = document.createElement('li');
        li.textContent = `${flag.url} — ${flag.note}`;
        linkFlagsList.appendChild(li);
      }
      linkFlagsBox.classList.remove('hidden');
    } else {
      linkFlagsBox.classList.add('hidden');
    }

    resetFollowup();
    followupCard.classList.remove('hidden');
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const message = messageInput.value.trim();
    if (!message) {
      showError('Please type or speak a message to check.');
      return;
    }

    hideError();
    verdictCard.classList.add('hidden');
    followupCard.classList.add('hidden');
    isChecking = true;
    checkBtn.disabled = true;
    applyLabels();

    try {
      const res = await fetch('/api/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showError('Something went wrong, please try again.');
        return;
      }

      lastMessage = message;
      lastResult = data;
      renderVerdict(data);
    } catch {
      showError('Something went wrong, please try again.');
    } finally {
      isChecking = false;
      checkBtn.disabled = false;
      applyLabels();
    }
  });

  followupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (followupUsed || !lastResult) return;

    const question = followupInput.value.trim();
    if (!question) {
      showError('Please enter a follow-up question.');
      return;
    }

    hideError();
    isAskingFollowup = true;
    followupInput.disabled = true;
    followupBtn.disabled = true;
    applyLabels();

    try {
      const res = await fetch('/api/followup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          originalMessage: lastMessage,
          previousResult: lastResult,
          question
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.answer) {
        showError('Something went wrong, please try again.');
        followupInput.disabled = false;
        followupBtn.disabled = false;
        return;
      }

      followupUsed = true;
      followupAnswer.textContent = data.answer;
      followupAnswer.classList.remove('hidden');
      followupForm.classList.add('hidden');
      followupNote.classList.remove('hidden');
    } catch {
      showError('Something went wrong, please try again.');
      followupInput.disabled = false;
      followupBtn.disabled = false;
    } finally {
      isAskingFollowup = false;
      applyLabels();
    }
  });

  applyLabels();
})();
