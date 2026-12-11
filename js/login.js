$(function(){
	if(isAuthenticated()){
		window.location.replace('profile.html');
		return;
	}

	$('#togglePassword').on('click', function(){
		const passwordInput = $('#password');
		const showing = passwordInput.attr('type') === 'text';
		passwordInput.attr('type', showing ? 'password' : 'text');
		$(this).attr('aria-label', showing ? 'Show password' : 'Hide password');
	});

	$('#loginForm').on('submit', function(event){
		event.preventDefault();
		const userId = $('#userId').val().trim();
		const username = $('#username').val().trim();
		const password = $('#password').val();
		const message = $('#loginMessage');
		message.removeClass('success-message').text('');
    
		if(!/^\d{4,10}$/.test(userId)){
			message.text('Please enter a valid numeric user ID.');
			return;
		}
		if(!/^[A-Za-z0-9._-]{3,30}$/.test(username)){
			message.text('Please enter a valid username.');
			return;
		}
		if(password.length === 0){
			message.text('Please enter your password.');
			return;
		}

		const button = $('#loginButton');
		button.prop('disabled', true).text('Validating...');

		$.ajax({
			url: `${DATA_FOLDER}profile_${encodeURIComponent(userId)}.json`,
			method: 'GET',
			dataType: 'json',
			cache: false
		}).done(function(profile){
			const valid = String(profile.user_id) === userId &&
			profile.username === username &&
			profile.password === password &&
			profile.account_status === 'active';

			if(valid){
				saveLogin(profile);
				message.addClass('success-message').text('Login successful. Redirecting...');
				window.location.href = 'profile.html';
			} 
			else{
				message.text('The user ID, username or password is incorrect. Please try again.');
			}
		}).fail(function(){
			message.text('Unable to find that profile. Check the user ID and try again.');
		}).always(function(){
			button.prop('disabled', false).text('Sign In');
		});
	});
});
