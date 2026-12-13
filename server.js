const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const DATA_FOLDER = path.join(ROOT, 'data');
const MAX_TRANSFER_CENTS = 100000000;

const MIME_TYPES = {
	'.html': 'text/html; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.svg': 'image/svg+xml',
	'.ico': 'image/x-icon'
};

function profilePath(userId){
	return path.join(DATA_FOLDER, `profile_${userId}.json`);
}

function transactionsPath(accountId){
	return path.join(DATA_FOLDER, `transactions_${accountId}.json`);
}

function readJson(file){
	return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function toCents(value){
	return Math.round(Number(value) * 100);
}

function fromCents(cents){
	return Math.round(cents) / 100;
}

function balanceInCents(data){
	return data.transactions.reduce((total, transaction) => {
		const amount = toCents(transaction.amount) || 0;
		const type = String(transaction.transaction_type).toLowerCase();

		if(type === 'deposit'){
			return total + amount;
		}
		if(type === 'withdrawal'){
			return total - amount;
		}

		return total;
	}, toCents(data.opening_balance) || 0);
}

function nextTransactionId(data){
	const highest = data.transactions.reduce((max, transaction) => {
		const match = /^TXN(\d+)$/.exec(String(transaction.transaction_id));
		return match ? Math.max(max, Number(match[1])) : max;
	}, 0);
	return `TXN${highest + 1}`;
}

function createConfirmationCode(){
	const characters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
	const bytes = crypto.randomBytes(8);
	let code = '';

	for(const byte of bytes){
		code += characters[byte % characters.length];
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

function writeJsonSafely(file, data){
	const temp = `${file}.tmp`;
	fs.writeFileSync(temp, JSON.stringify(data, null, 2) + '\n', 'utf8');
	fs.renameSync(temp, file);
}

class TransferError extends Error{
	constructor(status, message){
		super(message);
		this.status = status;
	}
}

function processTransfer(body){
	const userId = String(body.userId || '');
	const fromId = String(body.fromAccountId || '');
	const toId = String(body.toAccountId || '');
	const amountText = String(body.amount ?? '').trim();

	if(!/^\d{4,10}$/.test(userId)){
		throw new TransferError(401, 'You must be signed in to make a transfer.');
	}
	if(!/^\d+$/.test(fromId) || !/^\d+$/.test(toId)){
		throw new TransferError(400, 'Please select both a From account and a To account.');
	}
	if(fromId === toId){
		throw new TransferError(400, 'The From and To accounts must be different.');
	}

	if(!/^\d+(\.\d{1,2})?$/.test(amountText)){
		throw new TransferError(400, 'Please enter a valid amount (for example 150 or 150.25).');
	}
	const amountCents = toCents(amountText);
	if(amountCents <= 0){
		throw new TransferError(400, 'The transfer amount must be greater than $0.00.');
	}
	if(amountCents > MAX_TRANSFER_CENTS){
		throw new TransferError(400, 'The transfer amount cannot be more than $1,000,000.00.');
	}

	if(!fs.existsSync(profilePath(userId))){
		throw new TransferError(401, 'Your profile could not be found. Please sign in again.');
	}
	const profile = readJson(profilePath(userId));
	if(String(profile.user_id) !== userId || profile.account_status !== 'active'){
		throw new TransferError(403, 'This profile is not allowed to make transfers.');
	}

	const fromAccount = profile.bank_accounts.find(account => String(account.bank_account_id) === fromId);
	const toAccount = profile.bank_accounts.find(account => String(account.bank_account_id) === toId);
	if(!fromAccount || !toAccount){
		throw new TransferError(403, 'You can only transfer between your own accounts.');
	}
	if(!fs.existsSync(transactionsPath(fromId)) || !fs.existsSync(transactionsPath(toId))){
		throw new TransferError(500, 'Account information is temporarily unavailable.');
	}

	const fromData = readJson(transactionsPath(fromId));
	const toData = readJson(transactionsPath(toId));
	if(String(fromData.user_id) !== userId || String(toData.user_id) !== userId ||
		String(fromData.bank_account_id) !== fromId || String(toData.bank_account_id) !== toId){
		throw new TransferError(403, 'Account data could not be verified.');
	}

	const fromCurrency = fromAccount.currency || fromData.currency || profile.currency || 'CAD';
	const toCurrency = toAccount.currency || toData.currency || profile.currency || 'CAD';
	if(fromCurrency !== toCurrency){
		throw new TransferError(400, 'Transfers between different currencies are not supported.');
	}

	const fromBalanceBefore = balanceInCents(fromData);
	if(amountCents > fromBalanceBefore){
		throw new TransferError(400, `Insufficient funds. The available balance is $${(fromBalanceBefore / 100).toFixed(2)}.`);
	}

	const confirmationCode = createConfirmationCode();
	const date = todayDate();
	const amount = fromCents(amountCents);
	const fromLabel = `${capitalize(fromAccount.account_type)} account ${fromId}`;
	const toLabel = `${capitalize(toAccount.account_type)} account ${toId}`;

	fromData.transactions.push({
		transaction_id: nextTransactionId(fromData),
		transaction_date: date,
		transaction_type: 'withdrawal',
		description: `Transfer to ${toLabel}`,
		amount,
		currency: fromCurrency,
		confirmation_code: confirmationCode
	});
	toData.transactions.push({
		transaction_id: nextTransactionId(toData),
		transaction_date: date,
		transaction_type: 'deposit',
		description: `Transfer from ${fromLabel}`,
		amount,
		currency: toCurrency,
		confirmation_code: confirmationCode
	});

	const fromBalanceAfter = balanceInCents(fromData);
	const toBalanceAfter = balanceInCents(toData);
	fromData.current_balance = fromCents(fromBalanceAfter);
	toData.current_balance = fromCents(toBalanceAfter);

	const originalFrom = fs.readFileSync(transactionsPath(fromId), 'utf8');
	writeJsonSafely(transactionsPath(fromId), fromData);
	try{
		writeJsonSafely(transactionsPath(toId), toData);
	}
	catch(error){
		fs.writeFileSync(transactionsPath(fromId), originalFrom, 'utf8');
		throw new TransferError(500, 'The transfer could not be saved. No money was moved.');
	}

	return{
		confirmationCode,
		userId,
		date,
		amount,
		currency: fromCurrency,
		from: { accountId: fromId, accountType: fromAccount.account_type, balance: fromCents(fromBalanceAfter) },
		to: { accountId: toId, accountType: toAccount.account_type, balance: fromCents(toBalanceAfter) }
	};
}

function sendJson(response, status, data){
	response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
	response.end(JSON.stringify(data));
}

function handleTransfer(request, response){
	let raw = '';
	request.on('data', chunk => {
		raw += chunk;
		if(raw.length > 10000){
			request.destroy();
		}
	});
	request.on('end', () => {
		let body;
		try{
			body = JSON.parse(raw);
		}
		catch(error){
			sendJson(response, 400, { error: 'Invalid request.' });
			return;
		}

		try{
			sendJson(response, 200, processTransfer(body));
		}
		catch(error){
			if(error instanceof TransferError){
				sendJson(response, error.status, { error: error.message });
			}
			else{
				console.error(error);
				sendJson(response, 500, { error: 'Something went wrong. Please try again.' });
			}
		}
	});
}

function serveStatic(request, response){
	let urlPath = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
	if(urlPath === '/'){
		urlPath = '/index.html';
	}

	const file = path.normalize(path.join(ROOT, urlPath));
	if(!file.startsWith(ROOT + path.sep) || path.relative(ROOT, file).split(path.sep).some(part => part.startsWith('.'))){
		response.writeHead(403);
		response.end('Forbidden');
		return;
	}

	fs.readFile(file, (error, content) => {
		if(error){
			response.writeHead(404, { 'Content-Type': 'text/plain' });
			response.end('Not found');
			return;
		}
		response.writeHead(200, {
			'Content-Type': MIME_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
			'Cache-Control': 'no-store'
		});
		response.end(content);
	});
}

http.createServer((request, response) => {
	const pathname = new URL(request.url, 'http://localhost').pathname;

	if(pathname === '/api/transfer'){
		if(request.method !== 'POST'){
			sendJson(response, 405, { error: 'Use POST for transfers.' });
			return;
		}
		handleTransfer(request, response);
		return;
	}
	if(request.method !== 'GET' && request.method !== 'HEAD'){
		response.writeHead(405);
		response.end();
		return;
	}

	serveStatic(request, response);
}).listen(PORT, () => {
	console.log(`Bank Bank is running at http://localhost:${PORT}`);
});
