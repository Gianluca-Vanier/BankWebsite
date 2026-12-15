$(function(){
	if(!requireAuthentication()){
		return;
	}

	const userId = getCurrentUserId();
	const fromSelect = $('#fromAccount');
	const toSelect = $('#toAccount');
	const amountInput = $('#amount');
	const message = $('#transferMessage');
	const button = $('#transferButton');
	const requestedFrom = new URLSearchParams(window.location.search).get('from');
	let accounts = [];

	if(requestedFrom){
		$('#backLink').attr('href', `account.html?accountId=${encodeURIComponent(requestedFrom)}`).text('Back to Account Details');
	}

	loadProfile(userId).done(function(profile){
		if(String(profile.user_id) !== String(userId) || profile.account_status !== 'active'){
			logout();
			return;
		}

		const requests = profile.bank_accounts.map(account =>
			loadTransactions(account.bank_account_id).then(data => ({ account, data }))
		);

		$.when.apply($, requests).done(function(){
			const results = requests.length === 1 ? [arguments[0]] : Array.from(arguments);

			accounts = results
				.filter(({ data }) => String(data.user_id) === String(userId))
				.map(({ account, data }) => ({
					id: String(account.bank_account_id),
					type: account.account_type,
					currency: account.currency || profile.currency || 'CAD',
					balance: calculateAccountHistory(data).currentBalance,
					data
				}));

			if(accounts.length < 2){
				message.text('You need at least two accounts to make a transfer.');
				return;
			}

			fillSelect(fromSelect, 'Select an account to transfer from');
			fillSelect(toSelect, 'Select an account to transfer to');

			if(requestedFrom && accounts.some(account => account.id === requestedFrom)){
				fromSelect.val(requestedFrom);
			}

			fromSelect.add(toSelect).prop('disabled', false);
			button.prop('disabled', false);
			updateAccountOptions();
		}).fail(function(){
			message.text('Your accounts could not be loaded. Please try again later.');
		});
	}).fail(function(){
		logout();
	});

	function accountLabel(account){
		const name = account.type.charAt(0).toUpperCase() + account.type.slice(1);
		return `${name} Account - ${account.id} (${formatCurrency(account.balance, account.currency)})`;
	}

	function fillSelect(select, placeholder){
		select.empty().append($('<option>', { value: '', text: placeholder }));
		accounts.forEach(account => {
			select.append($('<option>', { value: account.id, text: accountLabel(account) }));
		});
	}

	function findAccount(id){
		return accounts.find(account => account.id === id);
	}

	function updateAccountOptions(){
		const fromId = fromSelect.val();
		toSelect.find('option').each(function(){
			const value = $(this).val();
			$(this).prop('disabled', value !== '' && value === fromId);
		});
		if(toSelect.val() && toSelect.val() === fromId){
			toSelect.val('');
		}

		const from = findAccount(fromId);
		$('#availableBalance').text(from ? `Available balance: ${formatCurrency(from.balance, from.currency)}` : '');
	}

	fromSelect.on('change', updateAccountOptions);
	fromSelect.add(toSelect).add(amountInput).on('input change', function(){
		message.text('');
	});

	function validate(){
		const from = findAccount(fromSelect.val());
		const to = findAccount(toSelect.val());
		const amountText = amountInput.val().trim();

		if(!from){
			return 'Please select the account to transfer from.';
		}
		if(!to){
			return 'Please select the account to transfer to.';
		}
		if(from.id === to.id){
			return 'The From and To accounts must be different.';
		}
		if(amountText === '' || isNaN(amountText)){
			return 'Please enter a valid amount (for example 150 or 150.25).';
		}

		const amountCents = Math.round(Number(amountText) * 100);
		if(amountCents <= 0){
			return 'The transfer amount must be greater than $0.00.';
		}
		if(amountCents > Math.round(from.balance * 100)){
			return `Insufficient funds. The available balance is ${formatCurrency(from.balance, from.currency)}.`;
		}

		return null;
	}

	$('#transferForm').on('submit', function(event){
		event.preventDefault();
		message.text('');

		const error = validate();
		if(error){
			message.text(error);
			return;
		}

		button.prop('disabled', true).text('Processing...');

		const from = findAccount(fromSelect.val());
		const to = findAccount(toSelect.val());
		const amount = Math.round(Number(amountInput.val().trim()) * 100) / 100;
		const confirmationCode = createConfirmationCode();
		const date = todayDate();

		from.data.transactions.push({
			transaction_id: nextTransactionId(from.data),
			transaction_date: date,
			transaction_type: 'withdrawal',
			description: `Transfer to ${capitalize(to.type)} account ${to.id}`,
			amount,
			currency: from.currency,
			confirmation_code: confirmationCode
		});
		to.data.transactions.push({
			transaction_id: nextTransactionId(to.data),
			transaction_date: date,
			transaction_type: 'deposit',
			description: `Transfer from ${capitalize(from.type)} account ${from.id}`,
			amount,
			currency: to.currency,
			confirmation_code: confirmationCode
		});
		saveUpdatedAccount(from.data);
		saveUpdatedAccount(to.data);

		sessionStorage.setItem('bankLastTransfer', JSON.stringify({
			confirmationCode,
			userId,
			date,
			amount,
			currency: from.currency,
			from: { accountId: from.id, accountType: from.type, balance: calculateAccountHistory(from.data).currentBalance },
			to: { accountId: to.id, accountType: to.type, balance: calculateAccountHistory(to.data).currentBalance }
		}));
		window.location.href = 'transfer-confirmation.html';
	});

	function nextTransactionId(data){
		let highest = 0;
		data.transactions.forEach(transaction => {
			const number = Number(String(transaction.transaction_id).replace('TXN', ''));
			if(number > highest){
				highest = number;
			}
		});
		return `TXN${highest + 1}`;
	}

	function createConfirmationCode(){
		const characters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
		let code = '';
		for(let i = 0; i < 8; i++){
			code += characters[Math.floor(Math.random() * characters.length)];
		}
		return `TRF-${code}`;
	}

	function todayDate(){
		const now = new Date();
		const month = String(now.getMonth() + 1).padStart(2, '0');
		const day = String(now.getDate()).padStart(2, '0');
		return `${now.getFullYear()}-${month}-${day}`;
	}

	function capitalize(text){
		return text.charAt(0).toUpperCase() + text.slice(1);
	}
});