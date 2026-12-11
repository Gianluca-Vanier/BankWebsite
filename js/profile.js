$(function(){
	if(!requireAuthentication()){
		return;
	} 
	
	const userId = getCurrentUserId();
	const message = $('#profileMessage');
	loadProfile(userId).done(function(profile){
		if(String(profile.user_id) !== String(userId) || profile.account_status !== 'active'){
			logout();
			return;
		}

		$('#welcomeUsername').text(profile.username);
		$('#profileUserId').text(profile.user_id);
		$('#profileUsername').text(profile.username);
		$('#profileStatus').text(profile.account_status);
		$('#accountCount').text(`${profile.bank_accounts.length} accounts`);

		const requests = profile.bank_accounts.map(account =>
			loadTransactions(account.bank_account_id).then(data => ({ account, data }))
		);

		$.when.apply($, requests).done(function(){
			let results;
			if(requests.length === 1){
				results = [arguments[0]];
			} 
			else{
				results = Array.from(arguments);
			} 

			const accountList = $('#accountList').empty();
			results.forEach(({ account, data }) => {
				const history = calculateAccountHistory(data);
				const accountName = account.account_type.charAt(0).toUpperCase() + account.account_type.slice(1);
				const row = $('<a>', {
				class: 'account-row',
					href: `account.html?accountId=${encodeURIComponent(account.bank_account_id)}`
				});
				const details = $('<span>', { class: 'account-main' });
				details.append($('<span>', { class: 'account-icon', text: account.account_type === 'chequing' ? '▣' : '▥' }));
				const labels = $('<span>', { class: 'account-labels' });
				labels.append($('<strong>').text(`${accountName} Account`));
				labels.append($('<small>').text(`Account ID: ${account.bank_account_id}`));
				details.append(labels);
				row.append(details);
				row.append($('<strong>', { class: 'account-balance' }).text(formatCurrency(history.currentBalance, account.currency || profile.currency)));
				row.append($('<span>', { class: 'row-arrow', text: '›' }));
				accountList.append(row);
			});
		}).fail(function(){
			message.text('One or more account transaction files could not be loaded.');
			$('#accountList').html('<p class="error-text">Account information is temporarily unavailable.</p>');
		});
	}).fail(function(){
		logout();
	});
});
