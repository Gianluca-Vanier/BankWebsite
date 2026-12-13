$(function(){
	if(!requireAuthentication()){
		return;
	}

	let transfer = null;
	try{
		transfer = JSON.parse(sessionStorage.getItem('bankLastTransfer'));
	}
	catch(error){
		transfer = null;
	}

	if(!transfer || String(transfer.userId) !== String(getCurrentUserId())){
		window.location.replace('transfer.html');
		return;
	}

	function accountName(type){
		return `${type.charAt(0).toUpperCase() + type.slice(1)} Account`;
	}

	$('#transferAmount').text(formatCurrency(transfer.amount, transfer.currency));
	$('#transferDate').text(formatDate(transfer.date));
	$('#confirmationCode').text(transfer.confirmationCode);

	$('#fromType').text(accountName(transfer.from.accountType));
	$('#fromId').text(transfer.from.accountId);
	$('#fromBalance').text(formatCurrency(transfer.from.balance, transfer.currency));

	$('#toType').text(accountName(transfer.to.accountType));
	$('#toId').text(transfer.to.accountId);
	$('#toBalance').text(formatCurrency(transfer.to.balance, transfer.currency));
});
