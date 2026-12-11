$(function(){
	if(!requireAuthentication()){
		return;
	} 
  
	const userId = getCurrentUserId();
	const accountId = new URLSearchParams(window.location.search).get('accountId');
	const filterMessage = $('#filterMessage');
	let allTransactions = [];
	let currency = 'CAD';

	if(!accountId || !/^\d+$/.test(accountId)){
		window.location.replace('profile.html');
		return;
	}

	loadProfile(userId).done(function (profile){
		if(String(profile.user_id) !== String(userId) || profile.account_status !== 'active'){
			logout();
			return;
		}
    
		const account = profile.bank_accounts.find(item => String(item.bank_account_id) === String(accountId));
		
		if(!account){
			window.location.replace('profile.html');
			return;
		}

		currency = account.currency || profile.currency || 'CAD';
		$('#accountTypeHeading').text(`${account.account_type.charAt(0).toUpperCase() + account.account_type.slice(1)} Account`);
		$('#accountIdText').text(account.bank_account_id);
		$('#transferLink').attr('href', `transfer.html?from=${encodeURIComponent(account.bank_account_id)}`);

		loadTransactions(accountId).done(function(data){
			if(String(data.user_id) !== String(userId) || String(data.bank_account_id) !== String(accountId)){
				$('#transactionRows').html('<tr><td colspan="5">Account data could not be verified.</td></tr>');
				return;
			}
			
			const history = calculateAccountHistory(data);
			$('#currentBalance').text(formatCurrency(history.currentBalance, currency));
			allTransactions = history.transactions;
			renderTransactions(allTransactions.slice(0, 20));
		}).fail(function(){
			$('#transactionRows').html('<tr><td colspan="5">Unable to load transaction history.</td></tr>');
		});
	}).fail(function(){
		logout();
	});

	function renderTransactions(transactions){
		const rows = $('#transactionRows').empty();
		
		if(transactions.length === 0){
			rows.append($('<tr>').append($('<td>', { colspan: 5, class: 'empty-state', text: 'No transactions found for the selected dates.' })));
		} 
		else{
			transactions.forEach(transaction => {
				const type = transaction.transaction_type.toLowerCase();
				const signedAmount = type === 'withdrawal' ? -Number(transaction.amount) : Number(transaction.amount);
				const row = $('<tr>');
				row.append($('<td>').text(formatDate(transaction.transaction_date)));
				row.append($('<td>').text(transaction.description));
				row.append($('<td>').append($('<span>', { class: `type-pill ${type}`, text: transaction.transaction_type })));
				row.append($('<td>', { class: `numeric ${signedAmount < 0 ? 'negative' : 'positive'}` }).text(`${signedAmount < 0 ? '−' : '+'}${formatCurrency(Math.abs(signedAmount), currency)}`));
				row.append($('<td>', { class: 'numeric' }).text(formatCurrency(transaction.balance_after, currency)));
				rows.append(row);
			});
		}
		
		$('#transactionCount').text(`${transactions.length} transaction${transactions.length === 1 ? '' : 's'} displayed`);
	}

	$('#dateFilterForm').on('submit', function(event){
		event.preventDefault();
		const start = $('#startDate').val();
		const end = $('#endDate').val();
		filterMessage.text('');
    
		if(start && end && start > end){
			filterMessage.text('The start date must be before or equal to the end date.');
			return;
		}
		
		const filtered = allTransactions.filter(transaction =>
			(!start || transaction.transaction_date >= start) &&
			(!end || transaction.transaction_date <= end)
		);
		renderTransactions(filtered);
	});

	$('#clearFilter').on('click', function(){
		$('#startDate, #endDate').val('');
		filterMessage.text('');
		renderTransactions(allTransactions.slice(0, 20));
	});
});
