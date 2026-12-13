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

	if(requestedFrom && /^\d+$/.test(requestedFrom)){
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
					balance: calculateAccountHistory(data).currentBalance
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
		const amountText = amountInput.val().trim().replace(/,/g, '');

		if(!from){
			return 'Please select the account to transfer from.';
		}
		if(!to){
			return 'Please select the account to transfer to.';
		}
		if(from.id === to.id){
			return 'The From and To accounts must be different.';
		}
		if(!/^\d+(\.\d{1,2})?$/.test(amountText)){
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

		$.ajax({
			url: 'api/transfer',
			method: 'POST',
			contentType: 'application/json',
			dataType: 'json',
			data: JSON.stringify({
				userId,
				fromAccountId: fromSelect.val(),
				toAccountId: toSelect.val(),
				amount: amountInput.val().trim().replace(/,/g, '')
			})
		}).done(function(result){
			sessionStorage.setItem('bankLastTransfer', JSON.stringify(result));
			window.location.href = 'transfer-confirmation.html';
		}).fail(function(xhr){
			if(xhr.status === 401){
				logout();
				return;
			}
			const serverMessage = xhr.responseJSON && xhr.responseJSON.error;
			message.text(serverMessage || 'The transfer could not be completed. Make sure the site is running with "node server.js".');
			button.prop('disabled', false).text('Submit Transfer');
		});
	});
});
