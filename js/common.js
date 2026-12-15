const DATA_FOLDER = "data/";

function setCookie(name, value, days){
	const expires = new Date(Date.now() + days * 86400000).toUTCString();
	document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax`;
}

function getCookie(name){
	const prefix = `${name}=`;
	const cookie = document.cookie.split('; ').find(row => row.startsWith(prefix));
	return cookie ? decodeURIComponent(cookie.substring(prefix.length)) : null;
}

function deleteCookie(name){
	document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax`;
}

function createLoginToken(){
	const bytes = new Uint8Array(24);
	
	if(window.crypto && window.crypto.getRandomValues){
		window.crypto.getRandomValues(bytes);
		return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
	}
	
	return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
}

function saveLogin(user){
	const token = createLoginToken();
	setCookie('bankLoginToken', token, 1);
	sessionStorage.setItem('bankLoginToken', token);
	sessionStorage.setItem('bankUserId', String(user.user_id));
	sessionStorage.setItem('bankUsername', user.username);
}

function isAuthenticated(){
	const cookieToken = getCookie('bankLoginToken');
	const sessionToken = sessionStorage.getItem('bankLoginToken');
	return Boolean(cookieToken && sessionToken && cookieToken === sessionToken && sessionStorage.getItem('bankUserId'));
}

function requireAuthentication(){
	if(!isAuthenticated()){
		window.location.replace('index.html');
		return false;
	}
	
	return true;
}

function logout(){
	deleteCookie('bankLoginToken');
	sessionStorage.removeItem('bankLoginToken');
	sessionStorage.removeItem('bankUserId');
	sessionStorage.removeItem('bankUsername');
	sessionStorage.removeItem('bankUpdatedAccounts');
	sessionStorage.removeItem('bankLastTransfer');
	window.location.replace('index.html');
}

function getCurrentUserId(){
	return sessionStorage.getItem('bankUserId');
}

function loadProfile(userId){
	return $.ajax({
		url: `${DATA_FOLDER}profile_${encodeURIComponent(userId)}.json`,
		method: 'GET',
		dataType: 'json',
		cache: false
	});
}

function getUpdatedAccounts(){
	return JSON.parse(sessionStorage.getItem('bankUpdatedAccounts')) || {};
}

function saveUpdatedAccount(data){
	const updated = getUpdatedAccounts();
	updated[data.bank_account_id] = data;
	sessionStorage.setItem('bankUpdatedAccounts', JSON.stringify(updated));
}

function loadTransactions(accountId){
	// accounts changed by a transfer are kept in sessionStorage since the json files can't be written to
	const updated = getUpdatedAccounts()[accountId];
	if(updated){
		return $.Deferred().resolve(updated).promise();
	}
	
	return $.ajax({
		url: `${DATA_FOLDER}transactions_${encodeURIComponent(accountId)}.json`,
		method: 'GET',
		dataType: 'json',
		cache: false
	});
}

function calculateAccountHistory(data){
	let runningBalance = Number(data.opening_balance) || 0;
	const chronological = data.transactions.map((transaction, index) => ({ ...transaction, _originalIndex: index }))
		.sort((a, b) => new Date(a.transaction_date) - new Date(b.transaction_date) || a._originalIndex - b._originalIndex);
	const withBalances = chronological.map(transaction => {
		const amount = Number(transaction.amount) || 0;
		
		if(transaction.transaction_type.toLowerCase() === 'deposit'){
			runningBalance += amount;
		} 
		else if(transaction.transaction_type.toLowerCase() === 'withdrawal'){
			runningBalance -= amount;
		} 
		
		return { ...transaction, balance_after: runningBalance };
	});

	return{
		currentBalance: runningBalance,
		transactions: withBalances.sort((a, b) => new Date(b.transaction_date) - new Date(a.transaction_date) || b._originalIndex - a._originalIndex)
	};
}

function formatCurrency(amount, currency = 'CAD'){
	return new Intl.NumberFormat('en-CA', { style: 'currency', currency }).format(Number(amount) || 0);
}

function formatDate(dateString){
	const date = new Date(`${dateString}T12:00:00`);
	return date.toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' });
}

$(function(){
	$('#logoutButton').on('click', logout);
	const username = sessionStorage.getItem('bankUsername');
	if(username){
		$('#headerUsername').text(username);
	} 
});
