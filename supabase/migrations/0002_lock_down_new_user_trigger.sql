-- handle_new_user only runs from the auth.users trigger. Nobody should call it through the API.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
